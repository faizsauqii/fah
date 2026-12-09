import { render, screen, fireEvent } from "@testing-library/react-native";
import MakanSiangScreen from "../src/screens/MakanSiangScreen";
import { clearDineNDashCache } from "../src/services/partners/DineNDashAdapter";

jest.mock("../src/context/AuthContext", () => {
  const auth = { token: null, isLoggedIn: false, handleAuthError: async () => false };
  return { useAuth: () => auth };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const json = (status, body) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) });
const html = (status) => Promise.resolve({ ok: false, status, text: () => Promise.resolve("<html>error code: 1033</html>") });

const LOCATIONS = {
  data_source: "sample",
  locations: [
    { id: "LABTEK_V", name: "Labtek V" },
    { id: "LABTEK_VIII", name: "Labtek VIII" },
  ],
};

describe("<MakanSiangScreen />", () => {
  beforeEach(() => {
    clearDineNDashCache();
    global.fetch = jest.fn();
  });

  test("Dine-N-Dash mati: pesan 'tidak tersedia' + Coba Lagi, tanpa crash", async () => {
    fetch.mockImplementation(() => html(530));
    await render(<MakanSiangScreen />);
    expect(await screen.findByText("Data Dine-N-Dash tidak tersedia: server mereka sedang tidak aktif.")).toBeTruthy();
    fetch.mockImplementation(() => json(200, LOCATIONS));
    await fireEvent.press(screen.getByText("Coba Lagi"));
    expect(await screen.findByText("Cari Warung")).toBeTruthy();
    expect(screen.getAllByText("Labtek V").length).toBeGreaterThan(0);
  });

  test("rekomendasi gagal di sisi Dine-N-Dash: pesan jelas + Coba Lagi, bukan daftar kosong", async () => {
    fetch.mockImplementation((url) => {
      if (url.includes("/mobility/locations")) return json(200, LOCATIONS);
      if (url.includes("/risk")) return json(200, { hours: [] });
      return json(200, {
        success: false,
        recommendations: [],
        unavailable_reasons: ["Warung A: Campus Mobility Service dependency error: HTTP 404 from the configured endpoint."],
      });
    });
    await render(<MakanSiangScreen />);
    await screen.findByText("Cari Warung");
    await fireEvent.press(screen.getByText("Cari Warung"));
    expect(
      await screen.findByText("Data Dine-N-Dash tidak tersedia: layanan pendukung di server mereka sedang bermasalah. Coba lagi nanti."),
    ).toBeTruthy();
    expect(screen.getByText("Coba Lagi")).toBeTruthy();
    expect(screen.queryByText(/Tidak ada warung yang sempat/)).toBeNull();
  });

  test("validasi: jam kelas sebelum jam berangkat ditolak tanpa memanggil server", async () => {
    fetch.mockImplementation(() => json(200, LOCATIONS));
    await render(<MakanSiangScreen />);
    await screen.findByText("Cari Warung");
    await fireEvent.changeText(screen.getByPlaceholderText("11:40"), "12:30");
    await fireEvent.changeText(screen.getByPlaceholderText("12:30"), "12:00");
    await fireEvent.press(screen.getByText("Cari Warung"));
    expect(screen.getByText("Jam kelas harus setelah jam berangkat (di hari yang sama)")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("hasil digabung dengan risiko JamHijau dan diberi pilihan teraman", async () => {
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const risk = {
      generatedAt: `${date}T10:00:00+07:00`,
      hours: ["11", "12"].map((hh) => ({ time: `${date}T${hh}:00:00+07:00`, level: "KUNING", factors: { uv: { level: "KUNING", uvIndex: 7 } } })),
    };
    fetch.mockImplementation((url) => {
      if (url.includes("/mobility/locations")) return json(200, LOCATIONS);
      if (url.includes("/risk")) return json(200, risk);
      return json(200, {
        success: true,
        recommendations: [
          { restaurant_id: "R003", restaurant_name: "Warung C", travel_to_restaurant_minutes: 11, waiting_minutes: 6, meal_duration_minutes: 18, travel_to_class_minutes: 5, remaining_minutes: 5 },
          { restaurant_id: "R004", restaurant_name: "Warung D", travel_to_restaurant_minutes: 6, waiting_minutes: 7, meal_duration_minutes: 18, travel_to_class_minutes: 4, remaining_minutes: 4 },
        ],
        unavailable_reasons: [],
      });
    });
    await render(<MakanSiangScreen />);
    await screen.findByText("Cari Warung");
    await fireEvent.changeText(screen.getByPlaceholderText("11:40"), "11:40");
    await fireEvent.changeText(screen.getByPlaceholderText("12:30"), "12:30");
    await fireEvent.press(screen.getByText("Cari Warung"));
    expect(await screen.findByText("Warung D")).toBeTruthy();
    expect(screen.getByTestId("meal-safest")).toHaveTextContent(/Warung D/);
    expect(screen.getByText(/Risiko: JamHijau/)).toBeTruthy();
  });
});
