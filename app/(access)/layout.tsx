import { Brand } from "@/components/brand";

export default function Access({ children }: { children: React.ReactNode }) {
  return <main className="access"><Brand /><section className="sheet stack">{children}</section></main>;
}
