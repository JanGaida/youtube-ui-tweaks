// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { detectGuiLocale } from "../locale";

describe("detectGuiLocale", () => {
    beforeEach(() => {
        document.documentElement.lang = "";
    });

    it("selects German for de base languages", () => {
        for (const lang of ["de", "de-DE", "de-AT", "DE-ch"]) {
            document.documentElement.lang = lang;
            expect(detectGuiLocale(), lang).toBe("de");
        }
    });

    it("falls back to English for every other or missing language", () => {
        for (const lang of ["en", "en-US", "fr", "es-ES", ""]) {
            document.documentElement.lang = lang;
            expect(detectGuiLocale(), lang).toBe("en");
        }
    });
});
