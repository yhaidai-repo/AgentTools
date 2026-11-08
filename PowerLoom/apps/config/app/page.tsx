import { redirect } from "next/navigation";

// The Configuration app is its Settings page.
export default function Home() {
  redirect("/settings");
}
