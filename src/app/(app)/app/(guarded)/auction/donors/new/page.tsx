import { redirect } from "next/navigation";

export default function NewDonorRedirect() {
  redirect("/app/parties/new");
}
