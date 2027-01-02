/** The site's three versions: `home` is the address to send, `href` the resume it leads to. */
export const RESUMES = [
  { label: "Full Stack", home: "/", href: "/resume/" },
  {
    label: "AI Applications",
    home: "/ai/",
    href: "/resume/ai/",
    title: "Software Developer, AI Applications",
    description: "Software developer building AI applications with TypeScript, React, APIs, and PostgreSQL.",
  },
  {
    label: "Logistics Software",
    home: "/logistics/",
    href: "/resume/logistics/",
    title: "Full-Stack Developer, Fleet and Logistics Software",
    description: "Full-stack developer with nearly 20 years of freight and fleet operations experience.",
  },
];

export const resumeFor = (pathname: string) =>
  RESUMES.find(({ home }) => home === `${pathname.replace(/\/$/, "")}/`) ?? RESUMES[0];
