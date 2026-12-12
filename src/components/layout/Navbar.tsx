"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { jumpToTop } from "@/lib/pageScroll";
import { ArrowRight, ChevronRight, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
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
              <Menu className="h-5 w-5" />
            </SheetTrigger>
            {/* Full-screen and opaque, with the header row repeated so the menu
                reads as the header opening out: logo where it was, close where the
                menu button was (Zjak, 2026-12-12: the old narrow drawer with
                unpadded links looked poor). Always dark (design-system.md). No
                backdrop blur behind an opaque panel. */}
            <SheetContent
              side="right"
              showCloseButton={false}
              className="gap-0 border-0 bg-background p-0 data-[side=right]:w-full data-[side=right]:border-l-0 data-[side=right]:sm:max-w-none"
            >
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-6">
                <Link
                  href="/"
                  onClick={() => {
                    setOpen(false);
                    handleHomeClick("/");
                  }}
                  className="flex items-center"
                >
                  <Image
                    src="/brand/capucor-logo-on-dark.png"
                    alt="Capucor Business Solutions"
                    height={32}
                    width={146}
                    sizes="146px"
                    className="h-8 w-auto"
                  />
                </Link>
                <SheetClose
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Close menu"
                      className="!relative -mr-2.5 !size-11 [&_svg:not([class*='size-'])]:size-5"
                    />
                  }
                >
                  <X className="h-5 w-5" />
                </SheetClose>
              </div>
              <SheetTitle className="sr-only">Menu</SheetTitle>

              <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto px-6 pt-4">
                <ul className="flex flex-col">
                  {siteConfig.nav.map((item) => {
                    const current =
                      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                    return (
                      <li key={item.href} className="border-b border-white/10">
                        <Link
                          href={item.href}
                          aria-current={current ? "page" : undefined}
                          className={`flex min-h-16 items-center justify-between text-[1.375rem] font-semibold tracking-tight transition-colors ${
                            current ? "text-foreground" : "text-foreground/75 hover:text-foreground"
                          }`}
                          onClick={() => {
                            setOpen(false);
                            handleHomeClick(item.href);
                          }}
                        >
                          <span className="flex items-center gap-3">
                            {item.label}
                            {current && (
                              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary" />
                            )}
                          </span>
                          <ChevronRight aria-hidden className="h-5 w-5 text-muted-foreground" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                {/* The one gradient button on this screen, then the quiet one. */}
                <div className="mt-auto flex flex-col gap-3 pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                  <Button
                    nativeButton={false}
                    render={<Link href="/pricing" onClick={() => setOpen(false)} />}
                    size="lg"
                    className="gradient-cta w-full gap-2"
                  >
                    <span className="relative z-[2] inline-flex items-center gap-2">
                      See your price <ArrowRight className="h-4 w-4" />
                    </span>
                  </Button>
                  <Button
                    nativeButton={false}
                    render={<a href={siteConfig.links.fitCall} onClick={() => setOpen(false)} />}
                    variant="outline"
                    size="lg"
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
