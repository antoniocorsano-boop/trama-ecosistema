import { LessonWorkspace } from "../../../components/LessonWorkspace";

export default async function LessonPage({params}: {params:Promise<{id:string}>}) {
  const {id}=await params;
  return <LessonWorkspace key={id} id={id}/>;
}
