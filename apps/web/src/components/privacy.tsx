import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeSwitcher } from "./theme-switcher";

const sections: Array<{ title: string; body: Array<string> }> = [
  {
    title: "In your browser",
    body: [
      "Your plans, plan names, registration priority details, change notices and theme stay in this browser. They are not sent anywhere unless you share a plan. Clearing this site's data removes them.",
    ],
  },
  {
    title: "Shared plans",
    body: [
      "A share link stores the term and the sections you selected. Your plan name, priority details and later edits are not shared. Anyone with the link can view it for 90 days, then it is deleted.",
      "When you share, Cloudflare checks that you are a person. To limit how often links are created, the server checks your IP address and a random ID kept in this browser, but does not store them.",
    ],
  },
  {
    title: "Analytics",
    body: ["Cloudflare counts page views without cookies."],
  },
];

export function Privacy() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-4 text-sm sm:px-6">
      <header className="grid gap-4">
        <div className="flex items-center justify-between">
          <Button size="sm" variant="ghost" className="-ml-2" render={<a href="/" />}>
            <ArrowLeft />
            Back to planner
          </Button>
          <ThemeSwitcher />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Privacy</h1>
          <p className="text-muted-foreground">sabaq has no accounts.</p>
        </div>
      </header>
      {sections.map(({ title, body }) => (
        <section key={title} className="grid gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {body.map((text) => (
            <p key={text} className="max-w-prose">
              {text}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
