// The book's contents page, with the page each part starts on.
export const BOOK = {
  title: "Eclipse of the Chi",
  subtitle: "A Novel of Igbo Mythology",
  author: "Agbapuru Chiso Richard Ebo",
  pages: 136,
  folder: "/books/eclipse-of-the-chi",
};

export type Part = { page: number; title: string; igbo?: string; about?: string };

export const PARTS: Part[] = [
  { page: 1, title: "Cover" },
  { page: 5, title: "Contents" },
  { page: 6, title: "Ụzọ Egbe: The Road of the Kite", about: "A map of the whole journey, with where it lies in Nigeria and Africa." },
  { page: 7, title: "Nwa Anya and the Forbidden Jar", igbo: "Isi Nke Mbụ", about: "The girl who asked too many questions. The jar. The Deceiver. The fall. The curse. The companions. The pilgrimage begins." },
  { page: 20, title: "Agụụ at Nkwọ Market", igbo: "Isi Nke Abụọ", about: "Nkwọ Market. The Starving Five. Madam Ujunwa. The Underworld. The demon clan. The first binding." },
  { page: 35, title: "Ọsọ Without End", igbo: "Isi Nke Atọ", about: "The Agu Plains. The tournament of arrows. Obi the hunter. The Exhausted Five. Adaeze. Okeke and the hunter’s way." },
  { page: 48, title: "Whispers in Ogba’s House", igbo: "Isi Nke Anọ", about: "The Ogbunike Caves. The riddle tournament. Chimere, spirit of memory. The Whispering Five. Chief Obiora. Osakwe and the demon catcher’s way." },
  { page: 60, title: "When Akwete Turned to Nkume", igbo: "Isi Nke Ise", about: "The Imo crossing. Azumini. Akwete. The weaving tournament. The Frozen Five. Chinyere. The dream of Dada Nwakata." },
  { page: 73, title: "Aru at the Red Lake", igbo: "Isi Nke Isii", about: "The feud at Umuezeala. The red lake. The Bloody Five. Mazi Okafor. The dream of Ala. The cleansing." },
  { page: 84, title: "Ọkụ Beneath the Ash", igbo: "Isi Nke Asaa", about: "Nteje. The ash city of Awka. Okwudili, the Nameless One. The Hollow Five. The forge-fire. Isma’il, the wind spirit." },
  { page: 95, title: "Mmiri Ojii, the Poisoned Creeks", igbo: "Isi Nke Asatọ", about: "The creeks of the delta. The boat race. Nwayi Ọcha’s temptation. The Water Spirits. Chief Dagogo. The dream of Mami Wata." },
  { page: 107, title: "When Ala Trembles", igbo: "Isi Nke Itoolu", about: "Okigwe. The mountain climbing tournament. Agho, the buried priest. Eze Uzoma. Amuneke the storyteller. Ugobi and the seven days of wisdom." },
  { page: 120, title: "Egbe Bere: The Kite Comes Home", igbo: "Isi Nke Iri", about: "The road home. The Whisper-Council. The final battle. The reclamation. Chukwu’s voice. Forgiveness. Homecoming." },
  { page: 135, title: "Okwu Igbo: A Glossary of Igbo Words" },
];

export const CHAPTER_WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export const pageSrc = (n: number) => `${BOOK.folder}/p${String(n).padStart(3, "0")}.webp`;

export function partOf(page: number): Part {
  let found = PARTS[0];
  for (const p of PARTS) if (p.page <= page) found = p;
  return found;
}
