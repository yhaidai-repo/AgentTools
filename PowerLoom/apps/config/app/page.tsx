import { redirect } from "next/navigation";

// The Configuration app opens on its first page.
export default function Home() {
  redirect("/integrations");
}
