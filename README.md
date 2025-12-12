## RAG Chat (LM Studio OpenAI-like)

Local “upload docs → ask questions” RAG chat UI backed by **LM Studio** running an **OpenAI-compatible** server.

### Prereqs

- **LM Studio** running the local server at `http://127.0.0.1:1234/v1`
- Models loaded in LM Studio:
  - **Chat**: `google/gemma-3-1b`
  - **Embeddings**: `text-embedding-embeddinggemma-300m-qat`

### Setup

1) Install deps

```bash
npm install
```

2) Create `.env.local` (copy from `.env.example`)

```bash
copy .env.example .env.local
```

3) Run the dev server

```bash
npm run dev
```

Open `http://localhost:3000`, upload a few text-like files, then chat. Each assistant reply shows **Sources** (filename + excerpt) from the local index.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
