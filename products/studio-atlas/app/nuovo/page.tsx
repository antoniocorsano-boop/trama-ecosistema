import { NewPathwayForm } from "../../components/NewPathwayForm";

export default async function NewPathwayPage({ searchParams }: {
  searchParams: Promise<{ modalita?: string | string[]; lezione?: string | string[] }>;
}) {
  const { modalita, lezione } = await searchParams;
  return <NewPathwayForm startInDocument={modalita === "DOCUMENT"} startInComposition={modalita === "COMPOSITION"} lessonEntry={lezione === "1"} />;
}
