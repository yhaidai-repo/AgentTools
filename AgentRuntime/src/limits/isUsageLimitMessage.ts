// A provider's usage or rate limit as its error text says it, by the providers' own phrases: Codex and ChatGPT ("You've hit
// your usage limit"), the Claude subscription ("5-hour limit reached", "Claude AI usage limit reached", "You've hit your
// limit", "spend limit reached (daily; resets 3pm)"), the OpenAI and Anthropic APIs ("Rate limit reached for", "exceeded your current quota", "credit balance is too
// low") and an HTTP 429 status. Other texts that only mention a limit or a quota ("Disk quota exceeded", "Budget limit
// reached", "Context limit reached", "429 rows affected") are not one: a wrong match would hold a provider's agents.
const PROVIDER_LIMIT_PHRASES = [
  /\byou(?:'|’)ve hit your (?:\w+ )?limit\b/i,
  /\byou(?:'|’)ve reached your (?:\w+ )?(?:usage |spend )?limit\b/i,
  /\b(?:claude(?: ai)?|codex|chatgpt|openai|anthropic) (?:\w+ )?(?:usage|spend|rate) limit\b/i,
  /\busage limit (?:reached|exceeded)\b/i,
  /\b(?:5-hour|five-hour|weekly|session|opus|sonnet) (?:usage )?limit reached\b/i,
  /\b(?:spend|spending) limit (?:reached|exceeded)\b/i,
  /\b(?:daily|weekly|monthly) (?:spend |usage )?limit (?:reached|exceeded)\b/i,
  /\bhit your usage limit\b/i,
  /\brate limit reached for\b/i,
  /\brate_limit_(?:error|exceeded)\b/i,
  /\bexceeded your current quota\b/i,
  /\binsufficient_quota\b/i,
  /\bcredit balance is too low\b/i,
  /\bout of (?:usage |extra )?credits\b/i,
  /\btoo many requests\b/i,
];

// The number only as a status: "HTTP 429", "status: 429", "API Error: 429", "429 Too Many Requests", {"status":429}.
const HTTP_429 = /\b(?:http\/?[\d.]*|status(?: code)?|api error|error code)\W{0,3}429\b|\b429 (?:too many requests|rate)|"status"\s*:\s*429\b/i;

export function isUsageLimitMessage(message: string): boolean {
  return HTTP_429.test(message) || PROVIDER_LIMIT_PHRASES.some((phrase) => phrase.test(message));
}
