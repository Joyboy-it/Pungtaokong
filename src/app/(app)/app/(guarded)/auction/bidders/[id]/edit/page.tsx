import { redirect } from "next/navigation";

export default async function EditBidderRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/app/parties/${id}/edit`);
}
