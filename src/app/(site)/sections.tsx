import { telephone } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";

export function Services({ site }: { site: Site }) {
  return (
    <ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
      {site.services.map((service) => (
        <li key={service.title}>
          <h3 className="text-lg font-semibold">{service.title}</h3>
          {service.text && <p className="mt-2 leading-relaxed text-slate-600">{service.text}</p>}
        </li>
      ))}
    </ul>
  );
}

export function Contact({ site }: { site: Site }) {
  return (
    <dl className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <dt className="text-sm text-slate-600">Phone</dt>
        {site.hotlines.map((number) => (
          <dd key={number} className="mt-1 font-medium">
            <a href={telephone(number)} className="hover:underline">
              {number}
            </a>
          </dd>
        ))}
      </div>
      <div>
        <dt className="text-sm text-slate-600">Email</dt>
        <dd className="mt-1 break-words font-medium">
          <a href={`mailto:${site.email}`} className="hover:underline">
            {site.email}
          </a>
        </dd>
      </div>
      <div>
        <dt className="text-sm text-slate-600">Office</dt>
        <dd className="mt-1 font-medium">{site.address}</dd>
      </div>
      {site.hours && (
        <div>
          <dt className="text-sm text-slate-600">Opening hours</dt>
          <dd className="mt-1 whitespace-pre-line font-medium">{site.hours}</dd>
        </div>
      )}
    </dl>
  );
}
