"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { jumpToTop } from "@/lib/pageScroll";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { siteConfig } from "@/config/site";

const HEADER_PX = 64;

/** "light" while a [data-nav-tone="light"] region is under the header's
 *  bottom edge (the homepage below the WHY turn), else "dark". */
function useToneUnderHeader() {
  const [tone, setTone] = useState<"dark" | "light">("dark");
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const light = Array.from(document.querySelectorAll('[data-nav-tone="light"]')).some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= HEADER_PX && r.bottom > HEADER_PX;
      });
      setTone(light ? "light" : "dark");
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return tone;
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const tone = useToneUnderHeader();

  const handleHomeClick = (href: string) => {
    if (href === "/" && pathname === "/") {
      jumpToTop();
    }
  };

  return (
    <header
      data-tone={tone}
      className={`site-header no-print sticky top-0 z-50 w-full border-b border-white/10 bg-background/70 shadow-[0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-xl${tone === "light" ? " light-tokens" : ""}`}
    >
      <nav className="max-w-7xl mx-auto px-6 flex items-center justify-between h-16">
        {/* Logo */}
        <Link
          href="/"
          onClick={() => handleHomeClick("/")}
          className="relative hover:opacity-80 transition-opacity flex items-center"
        >
          <Image
            src="/brand/capucor-logo-on-dark.png"
            alt="Capucor Business Solutions"
            // Rendered size (32 px tall at the file's 1208 × 265 ratio), so
            // next/image sees no one-sided resize (design review I5).
            height={32}
            width={146}
            priority
            sizes="146px"
            className="logo-dark h-8 w-auto"
          />
          {/* The light-page mark, shown while a light section is under the header. */}
          <Image
            src="/brand/capucor-logo-on-light.png"
            alt=""
            aria-hidden
            height={32}
            width={146}
            sizes="146px"
            className="logo-light absolute left-0 top-1/2 h-8 w-auto -translate-y-1/2"
          />
        </Link>

        {/* Desktop nav */}
        <ul className="hidden md:flex items-center gap-8">
          {siteConfig.nav.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={() => handleHomeClick(item.href)}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        {/* Desktop actions */}
        <div className="hidden md:flex items-center gap-2">
          {/* The quiet outline: the page's own gradient CTA is the one primary
              action per screen (design review A1). */}
          <Button
            nativeButton={false}
            render={<a href={siteConfig.links.fitCall} />}
            variant="outline"
          >
            Book a call
          </Button>
        </div>

        {/* Mobile */}
        <div className="flex md:hidden items-center gap-1">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open menu"
                  className="!size-11 [&_svg:not([class*='size-'])]:size-5"
                />
              }
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <SheetHeader>
                <SheetTitle className="text-left">Menu</SheetTitle>
              </SheetHeader>
              <nav className="mt-8 flex flex-col gap-1">
                {siteConfig.nav.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex min-h-11 items-center text-base font-medium text-foreground/90 hover:text-primary transition-colors"
                    onClick={() => {
                      setOpen(false);
                      handleHomeClick(item.href);
                    }}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="mt-4 pt-4 border-t border-white/10">
                  <Button
                    nativeButton={false}
                    render={<a href={siteConfig.links.fitCall} />}
                    variant="outline"
                    className="w-full"
                  >
                    Book a call
                  </Button>
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </header>
  );
}
