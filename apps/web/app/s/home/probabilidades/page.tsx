import { redirect } from "next/navigation";

// Probabilities moved into each game's sheet in the workshop.
export default function OddsPage() {
  redirect("/juegos");
}
