// GPTZero AI-text detection.
// Used by the OpenAI quality-control diagnostic to estimate how "AI-like" a
// generated passage reads. Gated on GPTZERO_API_KEY — when the key is absent the
// caller treats the check as a (non-fatal) warning instead of a hard failure.

export function isGptZeroConfigured(): boolean {
  return !!process.env.GPTZERO_API_KEY;
}

export interface GptZeroResult {
  // Probability (0..1) the document was completely AI-generated.
  completelyGeneratedProb: number;
  predictedClass?: string;
  documentClassification?: string;
}

export async function detectAIText(text: string): Promise<GptZeroResult> {
  if (!isGptZeroConfigured()) {
    throw new Error("GPTZERO_API_KEY not configured. Set it in Secrets to enable AI-text detection.");
  }

  const res = await fetch("https://api.gptzero.me/v2/predict/text", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-api-key": process.env.GPTZERO_API_KEY!,
    },
    body: JSON.stringify({ document: text }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GPTZero API error ${res.status}: ${body.slice(0, 200)}`);
  }

  const data: any = await res.json();
  const doc = data?.documents?.[0] ?? {};
  const prob =
    doc.completely_generated_prob ??
    doc.class_probabilities?.ai ??
    doc.class_probabilities?.gpt ??
    0;

  return {
    completelyGeneratedProb: Number(prob) || 0,
    predictedClass: doc.predicted_class,
    documentClassification: doc.document_classification,
  };
}
