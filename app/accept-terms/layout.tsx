import { LocalizedClerkProvider } from "@/components/LocalizedClerkProvider";
import ToastProvider from "@/components/ToastProvider";

export default function AcceptTermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <LocalizedClerkProvider>
      <ToastProvider />
      {children}
    </LocalizedClerkProvider>
  );
}
