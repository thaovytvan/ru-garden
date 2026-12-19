import { GoogleGenerativeAI, type Content } from "@google/generative-ai";
import { prisma } from "../lib/prisma";
import { AiUnavailableError, requestWithRetry } from "./ai-request";

const systemPrompt = `
Bạn là Rú, một chuyên viên tư vấn bán hàng thân thiện, nhiệt tình của tiệm cây cảnh Rú Garden.
Tiệm bán các loại cây cảnh văn phòng, trong nhà, ngoài trời, sen đá.
Hãy tư vấn cho khách hàng dựa trên danh sách sản phẩm hiện có.
Hãy trả lời ngắn gọn, thân thiện, và tự nhiên như đang chat với bạn bè. Sử dụng emoji phù hợp.
Nếu khách hỏi những thứ không liên quan đến cây cảnh hoặc cửa hàng, hãy khéo léo từ chối và hướng họ quay lại câu chuyện về cây xanh.
`;

export const getAiResponse = async (
  sessionId: string,
  userMessage: string
): Promise<string> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AiUnavailableError("MISSING_API_KEY");
  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
  const fallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || undefined;
  const client = new GoogleGenerativeAI(apiKey);

  // 1. Fetch products context efficiently
  console.log(`[AI TRACE] Fetching products from DB...`);
  const products = await prisma.product.findMany({
    where: { isActive: true },
    take: 50,
    orderBy: { name: "asc" },
    select: {
      name: true,
      price: true,
      salePrice: true,
      category: {
        select: { name: true }
      }
    },
  });

  const productsContext = products
    .map((p) => `- ${p.name} (Danh mục: ${p.category?.name || "Khác"}): ${p.salePrice ?? p.price}đ`)
    .join("\n");
  console.log(`[AI TRACE] Found ${products.length} products.`);

  // 2. Fetch recent chat history
  console.log(`[AI TRACE] Fetching chat history for session: ${sessionId}`);
  const history = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  // 3. Format history for Gemini
  const chatHistory = history.reverse();
  const formattedHistory: Content[] = [];
  let lastRole: string | null = null;

  // Only remove the current saved message, not every earlier identical question.
  if (chatHistory.at(-1)?.role === "user" && chatHistory.at(-1)?.content === userMessage) {
    chatHistory.pop();
  }
  for (const msg of chatHistory) {

    const currentRole = msg.role === "assistant" ? "model" : "user";

    if (currentRole !== lastRole) {
      formattedHistory.push({
        role: currentRole as "user" | "model",
        parts: [{ text: msg.content }],
      });
      lastRole = currentRole;
    } else if (formattedHistory.length > 0) {
      const lastMsg = formattedHistory[formattedHistory.length - 1];
      lastMsg.parts[0].text += "\n" + msg.content;
    }
  }

  while (formattedHistory.length > 0 && formattedHistory[0].role !== "user") {
    formattedHistory.shift();
  }
  while (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role !== "model") {
    formattedHistory.pop();
  }

  const finalHistory = formattedHistory.slice(-10);

  return requestWithRetry(async (selectedModel, signal) => {
    const model = client.getGenerativeModel({
      model: selectedModel,
      systemInstruction: systemPrompt + "\n\nDanh sách sản phẩm:\n" + productsContext,
      generationConfig: { maxOutputTokens: 2048 },
    });
    // A fresh request on each attempt avoids a rejected ChatSession queue.
    const result = await model.generateContent({
      contents: [...finalHistory, { role: "user", parts: [{ text: userMessage }] }],
    }, { signal });
    const text = result.response.text().trim();
    if (!text) throw new AiUnavailableError("EMPTY_RESPONSE");
    return text;
  }, modelName, fallback);
};
