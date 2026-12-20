/**
 * saveDD214Data adds to the saved DD-214 record. A value that is empty in the
 * new reading (no name, no birth date, no list) never replaces or blanks one
 * that is already saved. All people and dates are invented.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  saveDD214Data,
  getServiceHistory,
  clearDD214Data,
} from "./veteranProfile";

const saved = () => getServiceHistory().dd214Data;

const FIRST = {
  fullName: "Marlow Testwright",
  fullNameSourceForm: "DD214",
  lastName: "Testwright",
  firstName: "Marlow",
  dateOfBirth: "1985-03-14",
  branch: "Army",
  mos: "11B",
  entryDate: "2004-06-01",
  separationDate: "2010-05-31",
  separationType: "Honorable",
  militaryEducation: ["Basic Leader Course"],
  reenlisted: true,
  foreignService: true,
  extractedText: "first pasted text",
  confidence: 0.9,
};

beforeEach(() => {
  localStorage.clear();
  saveDD214Data(FIRST);
});

describe("saveDD214Data keeps saved values when the new reading is empty", () => {
  it("a birth date survives a paste that has none", () => {
    saveDD214Data({ branch: "Navy", dateOfBirth: null });
    expect(saved().dateOfBirth).toBe("1985-03-14");
    expect(saved().branch).toBe("Navy");
  });

  it("a birth date survives a paste that leaves the key out", () => {
    saveDD214Data({ branch: "Navy" });
    expect(saved().dateOfBirth).toBe("1985-03-14");
  });

  it("the name and its parts survive empty strings", () => {
    saveDD214Data({
      fullName: "",
      lastName: "",
      firstName: "  ",
      middleName: "",
      branch: "Navy",
    });
    expect(saved().fullName).toBe("Marlow Testwright");
    expect(saved().lastName).toBe("Testwright");
    expect(saved().firstName).toBe("Marlow");
  });

  it("the name's source form survives a paste that found no name", () => {
    saveDD214Data({ fullNameSourceForm: null, branch: "Navy" });
    expect(saved().fullNameSourceForm).toBe("DD214");
  });

  it("service fields, dates and lists survive empty values", () => {
    saveDD214Data({
      mos: "",
      entryDate: null,
      separationDate: undefined,
      militaryEducation: [],
      separationType: "",
    });
    expect(saved()).toMatchObject({
      mos: "11B",
      entryDate: "2004-06-01",
      separationDate: "2010-05-31",
      separationType: "Honorable",
      militaryEducation: ["Basic Leader Course"],
    });
  });

  it("an unknown tri-state (null) does not replace a saved yes or no", () => {
    saveDD214Data({ branch: "Navy", foreignService: null });
    expect(saved().foreignService).toBe(true);
  });

  it("a flag the paste did not mention keeps its saved value", () => {
    saveDD214Data({ branch: "Navy" });
    expect(saved().reenlisted).toBe(true);
  });
});

describe("saveDD214Data still takes real new values", () => {
  it("a new non-empty value replaces the saved one", () => {
    saveDD214Data({ branch: "Navy", mos: "HM", dateOfBirth: "1986-01-02" });
    expect(saved()).toMatchObject({
      branch: "Navy",
      mos: "HM",
      dateOfBirth: "1986-01-02",
    });
  });

  it("an explicit false replaces a saved true", () => {
    saveDD214Data({ foreignService: false, reenlisted: false });
    expect(saved().foreignService).toBe(false);
    expect(saved().reenlisted).toBe(false);
  });

  it("a new reading time is recorded", () => {
    const before = saved().dateProcessed;
    saveDD214Data({ branch: "Navy" });
    expect(saved().dateProcessed >= before).toBe(true);
  });

  it("the first save into an empty store works as before", () => {
    localStorage.clear();
    saveDD214Data({ branch: "Air Force" });
    expect(saved().branch).toBe("Air Force");
    expect(saved().dateOfBirth).toBeNull();
  });

  it("clearDD214Data still removes the record", () => {
    clearDD214Data();
    expect(saved()).toBeNull();
    saveDD214Data({ branch: "Navy" });
    expect(saved().dateOfBirth).toBeNull();
  });
});
