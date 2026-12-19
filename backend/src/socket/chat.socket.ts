import { Server, Socket } from "socket.io";
import { prisma } from "../lib/prisma";
import { getAiResponse } from "../services/ai.service";
import { AiUnavailableError } from "../services/ai-request";

export const setupChatSocket = (io: Server) => {
  const pending = new Set<string>();
  io.on("connection", (socket: Socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    socket.on("chat:join", async (sessionId: string) => {
      if (typeof sessionId !== "string" || !sessionId || sessionId.length > 128) return;
      try {
        await prisma.chatSession.upsert({
          where: { sessionId }, update: {}, create: { sessionId },
        });
        await socket.join(sessionId);
        const history = await prisma.chatMessage.findMany({
          where: { sessionId }, orderBy: { createdAt: "asc" },
        });
        socket.emit("chat:history", history);
        socket.emit("chat:joined", { sessionId, socketId: socket.id });
        socket.emit("chat:status", { pending: pending.has(sessionId) });
      } catch {
        console.error("Chat session initialization failed");
        socket.emit("chat:error", { message: "Không thể tải cuộc trò chuyện. Bạn hãy kết nối lại." });
      }
    });

    socket.on("chat:message", async (data: { sessionId?: string; content?: string } | undefined) => {
      const sessionId = data?.sessionId;
      const content = typeof data?.content === "string" ? data.content.trim() : "";
      if (!sessionId || typeof sessionId !== "string" || !socket.rooms.has(sessionId) ||
          !content || typeof content !== "string" || content.length > 4000) {
        socket.emit("chat:error", { message: "Chưa kết nối hoặc tin nhắn không hợp lệ (tối đa 4000 ký tự)." });
        return;
      }
      if (pending.has(sessionId)) {
        socket.emit("chat:status", { pending: true });
        return;
      }
      pending.add(sessionId);
      io.to(sessionId).emit("chat:status", { pending: true });
      const started = Date.now();
      try {
        const newUserMsg = await prisma.chatMessage.create({
          data: { sessionId, role: "user", content },
        });
        io.to(sessionId).emit("chat:message", newUserMsg);
        const aiResponse = await getAiResponse(sessionId, content);
        const newAiMsg = await prisma.chatMessage.create({
          data: { sessionId, role: "assistant", content: aiResponse },
        });
        io.to(sessionId).emit("chat:message", newAiMsg);
        console.log(`[AI TRACE] Reply delivered; session: ${sessionId}; elapsedMs: ${Date.now() - started}`);
      } catch (error) {
        const code = error instanceof AiUnavailableError ? error.code : "CHAT_PROCESSING_ERROR";
        console.error(`[AI TRACE] Reply failed; session: ${sessionId}; code: ${code}; elapsedMs: ${Date.now() - started}`);
        // Keep errors out of persisted conversation/model context. This event also
        // works with older frontends while their new deployment rolls out.
        io.to(sessionId).emit("chat:message", {
          id: `err-${Date.now()}`, role: "assistant",
          content: "Rú chưa nhận được câu trả lời từ dịch vụ AI. Bạn vui lòng thử lại sau một lát nhé! 🌿",
        });
      } finally {
        pending.delete(sessionId);
        io.to(sessionId).emit("chat:status", { pending: false });
      }
    });
    socket.on("disconnect", () => console.log(`🔌 Client disconnected: ${socket.id}`));
  });
};
