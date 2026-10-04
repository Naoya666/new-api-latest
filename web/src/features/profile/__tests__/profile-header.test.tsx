/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { render, screen } from "@testing-library/react";
import i18next from "i18next";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import zh from "@/i18n/locales/zh.json";
import { ROLE } from "@/lib/roles";

import { ProfileHeader } from "../components/profile-header";
import { VintageRailwayBadge } from "../components/vintage-railway-badge";
import type { UserProfile } from "../types";

const baseProfile: UserProfile = {
  id: 101,
  username: "kuro",
  display_name: "Kuro",
  role: ROLE.USER,
  group: "vip",
  quota: 5000000,
  used_quota: 1000000,
  request_count: 42,
  status: 1,
  aff_count: 0,
  aff_quota: 0,
  aff_history_quota: 0,
  created_time: 1700000000,
};

describe("ProfileHeader & VintageRailwayBadge", () => {
  beforeEach(async () => {
    await i18next.init({
      ...i18next.options,
      lng: "en",
      interpolation: { escapeValue: false },
    });
    i18next.addResourceBundle("zhCN", "translation", zh.translation);
  });

  afterEach(async () => {
    await i18next.changeLanguage("en");
  });

  it("renders passenger nameplate badge for standard user", () => {
    render(<ProfileHeader profile={baseProfile} loading={false} />);
    expect(screen.getByText("Passenger")).toBeVisible();
    expect(screen.getByText("PASSENGER")).toBeVisible();
    expect(screen.getByText("Kuro")).toBeVisible();
    expect(screen.getByText("User ID 101")).toBeVisible();
  });

  it("renders conductor nameplate badge for admin user", () => {
    const adminProfile: UserProfile = {
      ...baseProfile,
      role: ROLE.ADMIN,
    };
    render(<ProfileHeader profile={adminProfile} loading={false} />);
    expect(screen.getByText("Conductor")).toBeVisible();
    expect(screen.getByText("CREW")).toBeVisible();
  });

  it("renders train master nameplate badge for root/super admin user", () => {
    const superAdminProfile: UserProfile = {
      ...baseProfile,
      role: ROLE.SUPER_ADMIN,
    };
    render(<ProfileHeader profile={superAdminProfile} loading={false} />);
    expect(screen.getByText("Train Master")).toBeVisible();
    expect(screen.getByText("CHIEF")).toBeVisible();
  });

  it("displays Chinese railway identity roles correctly in Chinese locale", async () => {
    await i18next.changeLanguage("zhCN");

    const { rerender } = render(<VintageRailwayBadge role={ROLE.USER} />);
    expect(screen.getByText("乘客")).toBeVisible();

    rerender(<VintageRailwayBadge role={ROLE.ADMIN} />);
    expect(screen.getByText("乘务员")).toBeVisible();

    rerender(<VintageRailwayBadge role={ROLE.SUPER_ADMIN} />);
    expect(screen.getByText("列车长")).toBeVisible();
  });
});
