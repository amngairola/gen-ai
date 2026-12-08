import { GoogleGenAI } from "@google/genai";

const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

export async function extractQuestionFromImage(imageBase64, mimeType) {
  if (!SUPPORTED_IMAGE_TYPES.has(mimeType)) {
    throw new Error("Upload a JPG, PNG, or WebP image.");
  }
  if (typeof imageBase64 !== "string" || !imageBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
    throw new Error("The uploaded image data is invalid.");
  }

  const imageBytes = Buffer.from(imageBase64, "base64");
  if (imageBytes.length > MAX_IMAGE_BYTES) {
    throw new Error("The image must be 6 MB or smaller.");
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Image questions need GEMINI_API_KEY configured on the server.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash",
    contents: [{
      role: "user",
      parts: [
        {
          text: "Read the educational question in this image. Transcribe the full question accurately, including Hindi text, numbers, symbols, equations, choices, and diagrams described by labels. Do not solve or explain it. If unreadable, say which parts are unclear.",
        },
        { inlineData: { mimeType, data: imageBase64 } },
      ],
    }],
  });

  const extracted = response.text?.trim();
  if (!extracted) throw new Error("No readable question was found in the image.");
  return extracted;
}
