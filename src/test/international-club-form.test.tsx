import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ user: null as any, signUp: vi.fn(), invoke: vi.fn(), updateUser: vi.fn(), guard: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: state.user, loading: false, resetPassword: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signUp: state.signUp, updateUser: state.updateUser }, functions: { invoke: state.invoke } } }));
vi.mock("@/components/auth/DuplicateAccountGuard", () => ({ useDuplicateGuard: () => ({ guard: state.guard, dialog: null }) }));
vi.mock("@/components/HCaptcha", async () => {
  const React = await import("react");
  return { HCaptcha: React.forwardRef((_props, ref) => { React.useImperativeHandle(ref, () => ({ execute: async () => "synthetic-token" })); return null; }), verifyCaptchaToken: async () => true };
});
import RegisterInternationalClub from "@/pages/RegisterInternationalClub";
const mount = () => render(<MemoryRouter><RegisterInternationalClub /></MemoryRouter>);
const fill = () => {
  fireEvent.change(screen.getByLabelText("Club name"), { target: { value: "Example Club" } });
  fireEvent.change(screen.getByLabelText("Club address"), { target: { value: "example-club" } });
  fireEvent.change(screen.getByLabelText("Country"), { target: { value: "GB" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Example Owner" } });
  fireEvent.click(screen.getByRole("checkbox"));
};
beforeEach(() => { vi.clearAllMocks(); state.user=null; state.guard.mockResolvedValue(true); state.updateUser.mockResolvedValue({}); });
describe("international club signup and explicit creation", () => {
  it("sends confirmation metadata but does not create a club before confirmation", async () => {
    state.signUp.mockResolvedValue({ data: { user: { id: "synthetic", identities: [{}] }, session: null }, error: null });
    mount(); fill();
    fireEvent.change(screen.getByLabelText("Club currency"), { target: { value: "JPY" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "owner@example.invalid" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "ExamplePassword123" } });
    fireEvent.click(screen.getByRole("button", { name: "Register and confirm email" }));
    await screen.findByText("Check your email");
    expect(state.signUp).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ data: expect.objectContaining({ international_club: true, club_registration_type: "club_owner", club_country: "GB", club_currency: "JPY" }) }) }));
    expect(state.invoke).not.toHaveBeenCalled();
  });
  it("restores confirmed signup details and creates only after pressing Create", async () => {
    state.user={ email: "owner@example.invalid", user_metadata: { name: "Example Owner", club_name: "Example Club", club_subdomain: "example-club", club_country: "GB", club_currency: "GBP" } };
    state.invoke.mockResolvedValue({ data: { club: { subdomain: "example-club" } }, error: null });
    mount();
    await waitFor(() => expect(screen.getByLabelText("Club name")).toHaveValue("Example Club"));
    expect(state.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Create my club and start free trial" }));
    await screen.findByText("Your club is ready");
    expect(state.invoke).toHaveBeenCalledWith("create-club", { body: expect.objectContaining({ international: true, country: "GB", currency: "GBP" }) });
    expect(state.signUp).not.toHaveBeenCalled();
  });
  it("keeps entered details when club creation fails so the member can retry", async () => {
    state.user={ email: "owner@example.invalid", user_metadata: {} };
    state.invoke.mockResolvedValue({ data: { error: "That club address is already in use" }, error: null });
    mount(); fill();
    fireEvent.click(screen.getByRole("button", { name: "Create my club and start free trial" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That club address is already in use");
    expect(screen.getByLabelText("Club name")).toHaveValue("Example Club");
  });
});
