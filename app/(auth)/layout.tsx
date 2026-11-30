import { LocalizedClerkProvider } from "@/components/LocalizedClerkProvider";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <LocalizedClerkProvider>{children}</LocalizedClerkProvider>;
}
