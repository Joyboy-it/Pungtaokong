import { describe, expect, it } from "vitest";
import { assertLocalTestDatabase } from "@/lib/env";

describe("assertLocalTestDatabase", () => {
  it("allows pungtaokong on localhost", () => {
    expect(
      assertLocalTestDatabase("postgresql://postgres:secret@localhost:5432/pungtaokong"),
    ).toEqual({ host: "localhost", database: "pungtaokong" });
  });

  it("allows a name ending in _test on 127.0.0.1", () => {
    expect(assertLocalTestDatabase("postgresql://postgres:secret@127.0.0.1:5432/other_test")).toEqual(
      { host: "127.0.0.1", database: "other_test" },
    );
  });

  it("refuses a remote host", () => {
    expect(() =>
      assertLocalTestDatabase("postgresql://postgres:secret@db.example.com:5432/pungtaokong"),
    ).toThrow(/localhost/);
  });

  it("refuses a local database with another name", () => {
    expect(() => assertLocalTestDatabase("postgresql://postgres:secret@localhost:5432/production")).toThrow(
      /production/,
    );
  });

  it("refuses a missing url", () => {
    expect(() => assertLocalTestDatabase(undefined)).toThrow(/TEST_DATABASE_URL/);
  });
});
