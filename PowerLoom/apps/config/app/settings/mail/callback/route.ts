import { callbackResponse } from "@/lib/mailSignIn";
import { powerloom } from "@/lib/powerloom";

// Google sends the browser back here after a Gmail sign-in; PowerLoom trades the code (the secret and the token stay there) and the page says how it went.
export async function GET(request: Request) {
  return callbackResponse(request, (answer) => powerloom.POST("/api/mail/oauth/complete", { body: answer }));
}
