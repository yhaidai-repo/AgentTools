// What makes a recommended option too consequential to take without a person (KI-011): shipping, merging, deleting or changing data,
// credentials and money. A question or option that names one always waits, whatever the agent marked.
const RISKY = /\b(deploy\w*|release\w*|merge\w*|push\w*|delet\w*|drop\w*|truncat\w*|migrat\w*|production|prod|credential\w*|password\w*|secret\w*|token\w*|payment\w*|data (change|fix|correction)|fix(ing)? (the )?data|update (the )?data)\b/i;

export function isRisky(text: string): boolean {
  return RISKY.test(text);
}
