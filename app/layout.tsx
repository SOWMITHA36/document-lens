import "./style.css";
import type { ReactNode } from "react";
export const metadata = {title:"Document Lens",description:"Ask questions about your documents."};
export default function Layout({children}:{children:ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}