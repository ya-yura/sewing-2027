import Link from "next/link";
import { Scissors } from "lucide-react";

export function Brand() {
  return <Link className="brand" href="/"><Scissors aria-hidden /> ШвейПоток</Link>;
}
