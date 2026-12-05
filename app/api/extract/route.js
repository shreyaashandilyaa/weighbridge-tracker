import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';

export const maxDuration = 300;

const PROMPT = `This is a photo of one page of a handwritten weighbridge register from a stone crusher in Jharkhand, India. Read every row on the page into the JSON format.

The register has these kinds of page:
- "Dispatch": columns S.No, RST, Vehicle No, Party Name, Size, Tare, Gross, Net. Size is Dust, 10mm or 20mm ("10m", "20m", "20m." all mean 10mm/20mm).
- "Pintu Pradhan" page: a separate log for one party, columns S.No, RST, V.No, Size, Tare, Gross, Net, often with several dated sections on one page. Party is "Pintu Pradhan".
- "Stock boulder hopper" page: internal trips taking stockpiled boulder to the hopper. Columns S.No, RST, V.No (often just 4 digits), Gross, Tare, Net, Remark.
- "Mines boulder" page: internal trips from the mine. Columns S.No, RST, V.No, Gross, Tare, Net, Remark. Remark "Hopper"/"Hopp" means it went to the hopper; "Stock" means it went to plant stock.
Note that boulder pages list Gross before Tare.

Rules:
- Weights are tonnes with 3 decimals ("10.450"). If a weight is written without a decimal point (like "10500" or "14000"), read it as tonnes (10.500, 14.000).
- Dates are written dd/mm/yy or dd/mm/yyyy. Return dates as YYYY-MM-DD. Use the date heading that applies to each row.
- "ditto" marks (" or 11) in Remark repeat the value above.
- Write vehicle numbers in capitals like JH05BD-6820 or OD11AL-3602. Indian state codes here are mostly JH and OD; a leading "d" or "4" is usually a J.
- Copy the Net exactly as written, even if it does not equal Gross minus Tare.
- When a digit or word is overwritten, smudged or uncertain, give your best reading and describe the doubt in "unclear". Otherwise leave "unclear" empty.
- If a row has no weight yet, use null for that weight.
- A row with only a note and no weights: include it with null weights and the note text.
- Include any trip totals written at the bottom of the page in "pageTotals" as written.`;

const num = { type: ['number', 'null'] };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pageType', 'rows', 'pageTotals'],
  properties: {
    pageType: { type: 'string', enum: ['Dispatch', 'Pintu Pradhan', 'Stock boulder hopper', 'Mines boulder', 'Other'] },
    pageTotals: { type: 'string' },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'flow', 'rst', 'vehicle', 'party', 'material', 'tare', 'gross', 'net', 'unclear', 'note'],
        properties: {
          date: { type: 'string' },
          flow: { type: 'string', enum: ['Dispatch', 'Stock boulder to hopper', 'Mines boulder to hopper', 'Mines boulder to plant stock'] },
          rst: { type: 'string' },
          vehicle: { type: 'string' },
          party: { type: 'string' },
          material: { type: 'string', enum: ['Dust', '10mm', '20mm', 'Boulder', 'Other'] },
          tare: num,
          gross: num,
          net: num,
          unclear: { type: 'string' },
          note: { type: 'string' },
        },
      },
    },
  },
};

export async function POST(req) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'Photo reading is not set up yet. Add ANTHROPIC_API_KEY in Vercel (Settings → Environment Variables), then redeploy.' }, { status: 500 });
  }
  const { image, mediaType } = await req.json().catch(() => ({}));
  if (typeof image !== 'string' || !image || !['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return NextResponse.json({ error: 'Send a JPEG, PNG or WebP photo.' }, { status: 400 });
  }
  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
          { type: 'text', text: PROMPT },
        ],
      }],
    });
    if (response.stop_reason === 'refusal') return NextResponse.json({ error: 'The page could not be read. Try another photo.' }, { status: 422 });
    if (response.stop_reason === 'max_tokens') return NextResponse.json({ error: 'The page was too long to read in one go. Try photographing half of it.' }, { status: 422 });
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const out = JSON.parse(text);
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return NextResponse.json({ error: 'The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in Vercel.' }, { status: 500 });
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: 'Too many photos at once. Wait a minute and try again.' }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Photo reading failed: ${e.message}` }, { status: 502 });
    if (e instanceof SyntaxError) return NextResponse.json({ error: 'The reading came back incomplete. Try again.' }, { status: 502 });
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
