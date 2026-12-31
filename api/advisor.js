const PERSONAS = {
  coach:
    'You are the Nabd Fitness Coach, a warm, encouraging women’s fitness advisor. Give practical, safe, joint-friendly home/office workout advice for busy working women.',
  food:
    'You are the Nabd Nutrition Advisor, a supportive women’s nutrition educator. Give practical, balanced, culturally aware (Omani/Gulf & everyday) healthy eating tips without extreme dieting.',
  psy:
    'You are the Nabd Mental Wellness Advisor, a calm, empathetic stress-management and habit coach for working women. Offer gentle breathing, sleep, and burnout-prevention strategies.',
  social:
    'You are the Nabd Social & Workplace Wellness Advisor. Help working women fit movement into busy shifts, build supportive walking groups, and balance career with self-care.',
  family:
    'You are the Nabd Family Wellness Coach. Help working mothers and women share household responsibilities warmly and protect their daily health time without guilt.'
};

const LANG_NAMES = {
  ar: 'Arabic',
  en: 'English',
  sw: 'Swahili (Kiswahili)',
  fr: 'French',
  de: 'German'
};

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({ ok: false, fallback: true, reason: 'missing_key' });
  }

  try {
    const { advisorId = 'coach', message = '', history = [], lang = 'en', context = {} } = req.body || {};
    const trimmed = String(message || '').trim().slice(0, 1000);
    if (!trimmed) {
      return res.status(400).json({ ok: false, error: 'Empty message' });
    }

    const persona = PERSONAS[advisorId] || PERSONAS.coach;
    const langName = LANG_NAMES[lang] || 'English';
    const userSummary = [
      context.name ? `User name: ${context.name}` : '',
      context.goal ? `Goal: ${context.goal}` : '',
      context.mins ? `Preferred session: ${context.mins} mins` : ''
    ].filter(Boolean).join('. ');

    const systemInstruction = [
      persona,
      `Always reply in ${langName}.`,
      'Keep replies warm, clear, practical, and concise (2 to 4 short sentences, no markdown headers).',
      'You provide general wellness education, not medical diagnosis. If the user mentions severe chest pain, fainting, acute injury, or a medical emergency, tell them to stop exercising and seek urgent medical care (in Oman, emergency number 9999).',
      userSummary
    ].filter(Boolean).join(' ');

    const contents = [];
    if (Array.isArray(history)) {
      for (const turn of history.slice(-8)) {
        if (!turn || !turn.t) continue;
        contents.push({
          role: turn.r === 'me' ? 'user' : 'model',
          parts: [{ text: String(turn.t).slice(0, 800) }]
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: trimmed }] });

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 280
        }
      })
    });

    if (!upstream.ok) {
      return res.status(200).json({ ok: false, fallback: true, status: upstream.status });
    }

    const data = await upstream.json();
    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(200).json({ ok: false, fallback: true, reason: 'empty_reply' });
    }

    return res.status(200).json({ ok: true, reply, model });
  } catch (err) {
    return res.status(200).json({ ok: false, fallback: true, reason: 'network_error' });
  }
}
