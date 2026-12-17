import Image from "next/image";
import Link from "next/link";
import { getProducts, getSite, telephone } from "../site-content.ts";
import { ProductList } from "./product-list.tsx";
import { Contact, Services, Steps } from "./sections.tsx";

export const revalidate = 3600;

export default async function Home() {
  const site = await getSite();
  const products = await getProducts();
  return (
    <>
      <section className="bg-maize">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-14 pt-8 md:grid-cols-[1.15fr_1fr] md:pb-20 md:pt-12">
          <div>
            <h1 className="font-slab text-[2.75rem] font-extrabold leading-[1.05] sm:text-6xl lg:text-7xl">
              Rick Investments Limited
            </h1>
            <p className="mt-6 max-w-lg text-xl leading-relaxed">{site.intro}</p>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4 text-lg">
              <a
                href={telephone(site.hotlines[0])}
                className="rounded-md bg-ink px-6 py-3.5 font-semibold text-white hover:bg-[#243d5e]"
              >
                Call {site.hotlines[0]}
              </a>
              <Link href="/products" className="font-semibold underline underline-offset-4">
                See our products
              </Link>
            </div>
          </div>
          <Image
            src="/images/rick-investments-logo.png"
            alt=""
            width={871}
            height={900}
            className="pressed mx-auto h-auto w-72 md:w-full md:max-w-md"
            priority
          />
        </div>
        <div className="seam" />
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <h2 className="mb-8 font-slab text-3xl font-bold md:text-4xl">What we trade</h2>
        <Services site={site} />
      </section>

      {products.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 pb-16 md:pb-24">
          <h2 className="mb-3 font-slab text-3xl font-bold md:text-4xl">In the store</h2>
          <ProductList products={products.slice(0, 6)} />
          {products.length > 6 && (
            <Link href="/products" className="mt-6 inline-block text-lg font-semibold underline underline-offset-4">
              See all {products.length} products
            </Link>
          )}
        </section>
      )}

      <section className="bg-[#eef3f6]">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
          <h2 className="mb-10 font-slab text-3xl font-bold md:text-4xl">How to order</h2>
          <Steps />
        </div>
      </section>

      <section className="bg-maize">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
          <h2 className="sr-only">Contact</h2>
          <Contact site={site} />
        </div>
        <div className="seam" />
      </section>
    </>
  );
}
