# 🌿 Rú Garden - Houseplant E-commerce Ecosystem

Rú Garden is a full-stack e-commerce platform dedicated to tropical houseplants and green living solutions. Born from a passion for nature and technology, it connects urban dwellers with high-quality greenery through a modern, seamless digital experience.

## 📁 Project Structure

The project is organized into three main components:

- **`/frontend`**: The customer-facing storefront built with Next.js.
- **`/admin`**: A dedicated management portal for shop owners built with Vite & React.
- **`/backend`**: A robust API server handling business logic, database operations, and AI integrations.

---

## 🚀 Tech Stack

### Frontend (Storefront)
- **Framework**: `Next.js 16` (App Router)
- **UI Components**: `Radix UI Themes`, `Lucide React`
- **Styling**: `Tailwind CSS`, `CSS Modules`
- **Logic & State**: `TanStack Query`, `Axios`, `React Hook Form`
- **Animations**: `Framer Motion`
- **Real-time**: `Socket.io-client`

### Admin (Management Portal)
- **Framework**: `Vite` + `React 19`
- **Routing**: `React Router Dom`
- **Styling**: `Tailwind CSS`
- **Charts**: `Recharts` for sales and traffic analytics

### Backend (API Server)
- **Runtime & Framework**: `Node.js`, `Express 5`
- **ORM**: `Prisma` with `PostgreSQL`
- **AI**: `Google Generative AI (Gemini)` for automated plant care consultation
- **Files**: `Cloudinary` for optimized image storage
- **Communication**: `Socket.io` (real-time notifications), `Nodemailer` (email alerts)
- **Security**: `JWT`, `Bcrypt`, `Helmet`, `Express Rate Limit`

---

## ✨ Key Features

- **Storefront**:
    - AI-Powered Plant Consultant: Instant advice on plant care and diagnosis.
    - Responsive Product Catalog: Detailed categories, search, and filtering.
    - Smart Checkout: Voucher support, discount calculation, and order tracking.
    - Real-time Notifications: Dynamic updates on order status.
    - Blog Section: Guides and tips for green living.

- **Admin Portal**:
    - Product & Inventory Management (CRUD operations).
    - Order Fullfillment System with multiple statuses (Pending, Shipped, etc.).
    - Sales Analytics Dashboard with visual charts.
    - Role-Based Access Control (RBAC): Distinct permissions for Admin and Staff.
    - Customer Message Management.

---

## 🛠️ Getting Started

### Prerequisites
- Node.js (v18 or higher)
- PostgreSQL database
- Environment variables configured (see `.env.example` in each directory)

### Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/thaovytvan/ru-garden.git
   cd ru-garden
   ```

2. **Setup Backend**:
   ```bash
   cd backend
   npm install
   # Configure .env
   npx prisma generate
   npm run seed # Optional: seed initial data
   npm run dev
   ```

3. **Setup Admin**:
   ```bash
   cd ../admin
   npm install
   # Configure .env
   npm run dev
   ```

4. **Setup Frontend**:
   ```bash
   cd ../frontend
   npm install
   # Configure .env
   npm run dev
   ```

---

## Configure the chatbot model on Render

The backend reads `GEMINI_MODEL` when handling each AI request. Set it to the
exact Gemini model ID available to your Google AI Studio project. The API key
stays in the backend-only `GEMINI_API_KEY` variable.

1. Open Render Dashboard → `ru-garden-backend` → **Environment**.
2. Add `GEMINI_MODEL` with your chosen model ID (without quotes).
3. Save and redeploy the backend with this code change. Restart/redeploy after
   future changes to environment variables so the running process receives them.
4. Send a chat message and check logs for
   `[AI TRACE] Gemini attempt 1/3; model: <your chosen model>`.

For local development, add `GEMINI_MODEL=<your chosen model ID>` to `backend/.env`
and restart the backend. Never put the API key in frontend environment variables.

If `GEMINI_MODEL` is unset, empty, or whitespace-only, the backend continues using
`gemini-flash-latest` for compatibility. To switch away from that alias, explicitly
set a different supported model ID. Setting the variable alone does not guarantee
that provider overload (`503`) will stop; availability and quota depend on the
selected model and your project. No frontend rebuild or database migration is needed.

## 📝 Authors

**Thảo Vy** - *Initial Work & Developer*

---

## 🍃 "Nơi tình yêu thiên nhiên được nảy mầm và nuôi dưỡng."

### Chat timeout recovery

- Gemini requests have a 25-second deadline per attempt, with actual cancellation.
  Temporary HTTP 408/429/500/502/503/504 errors and timeouts are retried up to
  three attempts total, with increasing backoff (roughly 79 seconds maximum for
  the Gemini phase). Authentication/model configuration errors fail immediately.
- Optional: set `GEMINI_FALLBACK_MODEL` in Render to a different model ID available
  to your project. After a transient failure, attempts 2 and 3 use that model.
  For example, `gemini-flash-lite-latest` selects the Flash-Lite alias; confirm its
  availability and free quota in your Google AI Studio project before using it.
  Without this variable, retries use the primary model. No automatic paid tier
  or billing changes are made by the app; provider pricing still applies.
- Only real AI answers are saved. Provider errors are logged by code (`TIMEOUT`,
  `HTTP_503`, etc.), without logging keys or provider response bodies.
- Chat waits for session initialization before enabling Send. A reconnected tab
  restores history and pending status. The pending guard is in memory for the
  current single backend instance; restarting the server cancels in-flight work.
- Run backend regression checks with `cd backend && npm test`. These use mocked
  provider/database responses and never call Gemini or the production database.
