# BrainyBot

ChatGPT-style app built with Next.js (frontend + backend), connected to a Hugging Face model.

## 1) Hugging Face setup

1. Create an account at `https://huggingface.co`.
2. (Optional) Create an access token at `Settings -> Access Tokens`.
3. Select a model, for example: `Qwen/Qwen2.5-1.5B-Instruct`.
4. Create a Hugging Face Space and deploy your model there (recommended mode for this app).

## 2) Local setup

1. Install dependencies:
```bash
npm install
```

2. Create `.env.local` from `.env.example` and set your Space URL:
```env
HF_SPACE_URL=https://nvarshanayak-brainybot.hf.space
```

Optional fallback mode (only if you enabled HF Inference Providers):
```env
HF_API_KEY=hf_your_real_key
HF_MODEL=Qwen/Qwen2.5-1.5B-Instruct
```

3. Run locally:
```bash
npm run dev
```

Open `http://localhost:3000`.

## 3) Deploy to Vercel

1. Push this repo to GitHub.
2. Import the repo in Vercel: `https://vercel.com/new`.
3. Add environment variables in Vercel project settings:
- `HF_SPACE_URL` (recommended)
- `HF_API_KEY` and `HF_MODEL` (optional fallback router mode)
4. Deploy.

## Important files

- `app/page.tsx`: ChatGPT-style frontend
- `app/api/chat/route.ts`: backend API route that calls Hugging Face
- `.env.example`: required environment variables
