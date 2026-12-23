import type { Metadata } from "next";
import { PageHead } from "../sections.tsx";

export const metadata: Metadata = { title: "Photo credits" };

// Product photos come from Wikimedia Commons. Their licences ask for this credit. Each was resized and cropped.
const PHOTOS = [
  ["Atlantic Mackerel", "Scomber scombrus 217326414.jpg", "Mikael Nyman", "CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"],
  ["Croaker Fish", "Croaker fish caught from Ibeno LG Akwa Ibom state.jpg", "Liteekanem1", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"],
  ["Hake", "Merluccius capensis.jpg", "Frederick Hermanus Van der Bank, University of Johannesburg", "Free use with credit", ""],
  ["Herring", "Heringsfass.JPG", "Claus Ableiter", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"],
  ["Horse Mackerel", "Trachurus picturatus.jpg", "Etrusko25", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/"],
  ["Stockfish", "Stockfisch.wmt.jpg", "Wolfgang Meinhart, Hamburg", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/"],
];

export default function Credits() {
  return (
    <>
      <PageHead title="Photo credits">Product photos are from Wikimedia Commons, resized and cropped for this site.</PageHead>
      <section className="bg-canvas">
        <div className="wrap pb-20 md:pb-28">
          <ul className="max-w-3xl divide-y divide-white/10 rounded-[18px] bg-deep px-6 sm:px-8">
            {PHOTOS.map(([product, file, author, licence, url]) => (
              <li key={product} className="py-5">
                <p className="eyebrow">{product}</p>
                <p className="mt-1">
                  <a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`} className="link" target="_blank" rel="noopener noreferrer">
                    {file}
                  </a>{" "}
                  by {author},{" "}
                  {url ? <a href={url} className="link" target="_blank" rel="noopener noreferrer">{licence}</a> : licence}.
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
