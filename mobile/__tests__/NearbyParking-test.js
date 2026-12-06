import { render, screen, fireEvent } from "@testing-library/react-native";
import NearbyParking from "../src/components/NearbyParking";
import { clearParkirInCache } from "../src/services/partners/ParkirInAdapter";

jest.mock("../src/context/AuthContext", () => {
  const auth = { handleAuthError: async () => false };
  return { useAuth: () => auth };
});

const json = (status, body) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) });
const html = (status) => Promise.resolve({ ok: false, status, text: () => Promise.resolve("<html>503</html>") });

const LOCATIONS = { locations: [{ id: "loc-1", name: "Kampus ITB", lat: -6.8915, lon: 107.6107 }] };
const ZONES = {
  data: [
    { zoneId: "Z-ITB", name: "Jl. Ganesha (ITB)", lat: -6.8933, lng: 107.6105, totalSlots: 16, freeSlots: 11, tariffPerHour: 3000, distanceKm: 0.2 },
    { zoneId: "Z-DAGO", name: "Jl. Ir. H. Juanda (Dago)", lat: -6.8853, lng: 107.6134, totalSlots: 28, freeSlots: 4, tariffPerHour: 7500, distanceKm: 0.75 },
  ],
};

describe("<NearbyParking />", () => {
  beforeEach(() => {
    clearParkirInCache();
    global.fetch = jest.fn();
  });

  test("menampilkan zona yang disarankan dan sumber data ParkirIn", async () => {
    fetch.mockImplementation((url) => (url.includes("/me/locations") ? json(200, LOCATIONS) : json(200, ZONES)));
    await render(<NearbyParking token="jwt" locationId="loc-1" level="MERAH" />);
    expect(await screen.findByText("Jl. Ganesha (ITB)")).toBeTruthy();
    expect(screen.getByTestId("parking-recommended")).toBeTruthy();
    expect(screen.getByText(/Data parkir: ParkirIn/)).toBeTruthy();
  });

  test("ParkirIn mati: pesan 'tidak tersedia' + Coba Lagi, tanpa crash", async () => {
    fetch.mockImplementation((url) => (url.includes("/me/locations") ? json(200, LOCATIONS) : html(503)));
    await render(<NearbyParking token="jwt" locationId="loc-1" level="HIJAU" />);
    expect(await screen.findByText("Data ParkirIn tidak tersedia: server mereka sedang tidak aktif.")).toBeTruthy();
    fetch.mockImplementation((url) => (url.includes("/me/locations") ? json(200, LOCATIONS) : json(200, ZONES)));
    await fireEvent.press(screen.getByText("Coba Lagi"));
    expect(await screen.findByText("Jl. Ganesha (ITB)")).toBeTruthy();
  });

  test("tidak ada zona dalam 1 km: kondisi kosong", async () => {
    fetch.mockImplementation((url) => (url.includes("/me/locations") ? json(200, LOCATIONS) : json(200, { data: [] })));
    await render(<NearbyParking token="jwt" locationId="loc-1" level="HIJAU" />);
    expect(await screen.findByText("Tidak ada zona parkir ParkirIn dalam radius 1 km dari lokasi ini.")).toBeTruthy();
  });
});
