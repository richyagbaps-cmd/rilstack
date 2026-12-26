import type { Metadata } from "next";
import { BOOK } from "./chapters.ts";
import { Flipbook } from "./flipbook.tsx";

export const metadata: Metadata = {
  title: { absolute: `${BOOK.title}: ${BOOK.subtitle}, by ${BOOK.author}` },
  description: `Read ${BOOK.title}, ${BOOK.subtitle.toLowerCase()} by ${BOOK.author}. Turn the pages online, on a phone or a computer.`,
  openGraph: {
    title: BOOK.title,
    description: `${BOOK.subtitle}, by ${BOOK.author}.`,
    images: [{ url: `${BOOK.folder}/p001.webp`, width: 1000, height: 1414 }],
  },
};

export default function Page() {
  return <Flipbook />;
}
