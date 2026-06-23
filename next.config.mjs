/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "@langchain/langgraph",
    "langchain",
    "@xenova/transformers",
    "@qdrant/js-client-rest",
    "postgres",
    "tesseract.js",
  ],
};

export default nextConfig;
