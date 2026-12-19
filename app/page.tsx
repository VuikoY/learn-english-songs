import PhraseMixGame from "@/components/game/PhraseMixGame";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6">
      <PhraseMixGame />
    </main>
  );
}
