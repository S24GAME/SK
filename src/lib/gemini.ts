import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ProofVerificationResult {
  decision: 'approved' | 'needs_review' | 'rejected';
  confidence: number;
  reason: string;
  checks: {
    ocrSummary: string;
    mediaIntegrity: string;
    urlValidation: string;
    duplicateRisk: string;
    manipulationDetected: boolean;
    spamDetected: boolean;
    fraudRiskLevel: 'low' | 'medium' | 'high';
  };
}

export async function verifyTaskProofWithAI(params: {
  taskTitle: string;
  taskPlatform: string;
  taskDescription: string;
  taskInstructions: string;
  targetUrl: string;
  expectedProofType: string;
  proofText: string;
  proofUrl: string;
  mediaBase64?: string;
  mediaMime?: string;
  isDuplicateHash: boolean;
  userHonorScore: number;
  minHonorForAutoApprove: number;
  autoApproveConfidenceThreshold: number;
}): Promise<ProofVerificationResult> {
  if (params.isDuplicateHash) {
    return {
      decision: 'rejected',
      confidence: 99,
      reason: 'Duplicate proof detected: This exact media or submission fingerprint has already been used.',
      checks: {
        ocrSummary: 'Blocked by duplicate fingerprint check before processing.',
        mediaIntegrity: 'Duplicate artifact hash matched existing submission.',
        urlValidation: params.proofUrl ? 'Skipped due to duplicate detection.' : 'N/A',
        duplicateRisk: 'HIGH — Exact match in submission ledger',
        manipulationDetected: false,
        spamDetected: true,
        fraudRiskLevel: 'high',
      },
    };
  }

  const ai = getAiClient();

  const promptText = `You are the SL Global Tasks AI Proof Verification Engine.
Verify whether this user's submitted proof genuinely satisfies the task requirements.

TASK DETAILS:
- Title: ${params.taskTitle}
- Platform: ${params.taskPlatform}
- Description: ${params.taskDescription}
- Instructions: ${params.taskInstructions || 'Complete the action at the target URL and submit authentic proof.'}
- Target URL: ${params.targetUrl}
- Expected Proof Type: ${params.expectedProofType}

USER SUBMISSION:
- Proof Text / Notes: ${params.proofText || '(none)'}
- Submitted Proof URL: ${params.proofUrl || '(none)'}
- Media Attached: ${params.mediaBase64 ? `Yes (${params.mediaMime})` : 'No'}
- User Honor Score: ${params.userHonorScore}/100

EVALUATE ALL CHECKS:
1. OCR & Visual Verification: Read any visible usernames, timestamps, follow/subscribe/join buttons, or confirmation text in the attached image or video.
2. Media Integrity & Manipulation Detection: Detect cropped fakes, edited text overlays, generic stock images, blank screens, or mismatched platforms.
3. URL Validation: Verify the submitted URL format and platform relevance if applicable.
4. Spam & Fraud Detection: Flag nonsense text, repetitive spam, or mismatched proof.

Decision rules:
- Use "approved" ONLY when proof clearly shows the task was completed authentically with high confidence (>= ${params.autoApproveConfidenceThreshold}).
- Use "needs_review" when proof is plausible but ambiguous, partial, low resolution, or requires human inspection.
- Use "rejected" when proof is clearly wrong, unrelated, empty, spam, fake, or manipulated.`;

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
    { text: promptText },
  ];

  if (params.mediaBase64 && params.mediaMime) {
    parts.unshift({
      inlineData: {
        data: params.mediaBase64,
        mimeType: params.mediaMime,
      },
    });
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          decision: {
            type: Type.STRING,
            description: 'Must be one of: approved, needs_review, rejected',
          },
          confidence: {
            type: Type.INTEGER,
            description: 'Confidence score from 0 to 100',
          },
          reason: {
            type: Type.STRING,
            description: 'Clear explanation for the user or reviewer',
          },
          checks: {
            type: Type.OBJECT,
            properties: {
              ocrSummary: { type: Type.STRING },
              mediaIntegrity: { type: Type.STRING },
              urlValidation: { type: Type.STRING },
              duplicateRisk: { type: Type.STRING },
              manipulationDetected: { type: Type.BOOLEAN },
              spamDetected: { type: Type.BOOLEAN },
              fraudRiskLevel: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<ProofVerificationResult>;

  let decision: 'approved' | 'needs_review' | 'rejected' =
    parsed.decision === 'approved' || parsed.decision === 'rejected'
      ? parsed.decision
      : 'needs_review';
  const confidence = typeof parsed.confidence === 'number' ? Math.max(0, Math.min(100, parsed.confidence)) : 50;
  let reason = parsed.reason || 'AI verification completed.';

  const manipulationDetected = Boolean(parsed.checks?.manipulationDetected);
  const spamDetected = Boolean(parsed.checks?.spamDetected);
  const fraudRiskLevel =
    parsed.checks?.fraudRiskLevel === 'high' || parsed.checks?.fraudRiskLevel === 'medium'
      ? parsed.checks.fraudRiskLevel
      : 'low';

  if (manipulationDetected || spamDetected || fraudRiskLevel === 'high') {
    decision = 'rejected';
  } else if (decision === 'approved') {
    if (confidence < params.autoApproveConfidenceThreshold) {
      decision = 'needs_review';
      reason = `${reason} (Routed to human review: confidence ${confidence}% below threshold ${params.autoApproveConfidenceThreshold}%).`;
    } else if (params.userHonorScore < params.minHonorForAutoApprove) {
      decision = 'needs_review';
      reason = `${reason} (Routed to manual review: Honor Score ${params.userHonorScore} requires verification).`;
    }
  }

  return {
    decision,
    confidence,
    reason,
    checks: {
      ocrSummary: parsed.checks?.ocrSummary || 'Analyzed',
      mediaIntegrity: parsed.checks?.mediaIntegrity || 'Verified',
      urlValidation: parsed.checks?.urlValidation || (params.proofUrl ? 'Checked' : 'N/A'),
      duplicateRisk: parsed.checks?.duplicateRisk || 'Low — Unique submission',
      manipulationDetected,
      spamDetected,
      fraudRiskLevel,
    },
  };
}

export async function runSearchGroundedVerification(queryText: string) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `You are an analyst for SL Global Tasks. Verify and answer accurately with current web facts: ${queryText}`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map((c) => {
      const web = (c as { web?: { uri?: string; title?: string } }).web;
      return web?.uri ? { title: web.title || web.uri, uri: web.uri } : null;
    })
    .filter((x): x is { title: string; uri: string } => x !== null);

  return {
    answer: response.text || 'No grounded answer returned.',
    sources,
  };
}

export async function runMapsGroundedDiscovery(
  queryText: string,
  coords?: { latitude: number; longitude: number },
) {
  const ai = getAiClient();
  const config: Record<string, unknown> = {
    tools: [{ googleMaps: {} }],
  };
  if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
    config['toolConfig'] = {
      retrievalConfig: {
        latLng: {
          latitude: coords.latitude,
          longitude: coords.longitude,
        },
      },
    };
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `You are a location-aware campaign assistant for SL Global Tasks. Find real places and local business review opportunities for: ${queryText}`,
    config,
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const places = chunks
    .map((c) => {
      const maps = (
        c as {
          maps?: {
            uri?: string;
            title?: string;
            placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
          };
        }
      ).maps;
      if (!maps?.uri) return null;
      return {
        title: maps.title || 'Google Maps Place',
        uri: maps.uri,
        snippets:
          maps.placeAnswerSources?.reviewSnippets
            ?.map((s) => s.content)
            .filter((s): s is string => Boolean(s)) || [],
      };
    })
    .filter((x): x is { title: string; uri: string; snippets: string[] } => x !== null);

  return {
    markdown: response.text || 'No places returned.',
    places,
  };
}

export async function runHighThinkingAnalysis(promptText: string) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: promptText,
    config: {
      systemInstruction:
        'You are the SL Global Tasks Principal Risk, Fraud & Campaign Strategist. Provide structured, concise, actionable guidance.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
    },
  });
  return {
    analysis: response.text || '',
  };
}
