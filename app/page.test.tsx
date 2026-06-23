import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "@/app/page";

describe("home page", () => {
  it("renders the assistant header and disclaimer", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: /California Tenant Rights Assistant/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Legal information, not legal advice/i).length).toBeGreaterThan(0);
  });

  it("offers a lease upload control", () => {
    render(<Home />);
    expect(screen.getByText(/Upload lease/i)).toBeInTheDocument();
  });
});
