import { render, screen, fireEvent } from "@testing-library/react-native";
import TambahLokasiScreen from "../src/screens/TambahLokasiScreen";
import { clearGeocodingCache } from "../src/services/partners/GeocodingAdapter";

jest.mock("../src/context/AuthContext", () => {
  const auth = { token: "t", isLoggedIn: true, handleAuthError: async () => false };
  return { useAuth: () => auth };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("../src/utils/location", () => ({ getCurrentCoords: jest.fn() }));

const json = (status, body) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) });

const navigation = { goBack: jest.fn() };

describe("<TambahLokasiScreen /> pencarian nama tempat", () => {
  beforeEach(() => {
    clearGeocodingCache();
    global.fetch = jest.fn();
  });

  test("cari, pilih hasil, lalu nama dan koordinat terisi otomatis", async () => {
    fetch.mockImplementation(() =>
      json(200, [
        {
          place_id: 1,
          lat: "-6.8932215",
          lon: "107.6107421",
          name: "Taman Ganesha",
          display_name: "Taman Ganesha, Coblong, Bandung, Jawa Barat, Indonesia",
        },
      ]),
    );
    await render(<TambahLokasiScreen navigation={navigation} />);
    await fireEvent.changeText(screen.getByPlaceholderText("mis. Taman Ganesha, Sabuga, Alun-alun Bandung"), "taman ganesha");
    await fireEvent.press(screen.getByText("Cari"));
    await fireEvent.press(await screen.findByLabelText("Pilih Taman Ganesha"));
    expect(screen.getByDisplayValue("Taman Ganesha")).toBeTruthy();
    expect(screen.getByDisplayValue("-6.8932")).toBeTruthy();
    expect(screen.getByDisplayValue("107.6107")).toBeTruthy();
    expect(screen.getByText("Koordinat diisi dari: Taman Ganesha, Coblong, Bandung, Jawa Barat, Indonesia")).toBeTruthy();
  });

  test("tidak ditemukan dan server mati menampilkan pesan, tanpa crash", async () => {
    fetch.mockImplementationOnce(() => json(200, []));
    await render(<TambahLokasiScreen navigation={navigation} />);
    const input = screen.getByPlaceholderText("mis. Taman Ganesha, Sabuga, Alun-alun Bandung");
    await fireEvent.changeText(input, "tempat antah berantah");
    await fireEvent.press(screen.getByText("Cari"));
    expect(await screen.findByText("Tempat tidak ditemukan. Coba nama lain, atau isi koordinat secara manual.")).toBeTruthy();

    fetch.mockImplementationOnce(() => Promise.reject(new TypeError("Network request failed")));
    await fireEvent.changeText(input, "sabuga");
    await fireEvent.press(screen.getByText("Cari"));
    expect(await screen.findByText("Data OpenStreetMap tidak tersedia: server mereka tidak dapat dihubungi.")).toBeTruthy();
  });

  test("kurang dari 3 huruf tidak memanggil server", async () => {
    await render(<TambahLokasiScreen navigation={navigation} />);
    await fireEvent.changeText(screen.getByPlaceholderText("mis. Taman Ganesha, Sabuga, Alun-alun Bandung"), "ab");
    await fireEvent.press(screen.getByText("Cari"));
    expect(screen.getByText("Ketik minimal 3 huruf nama tempat.")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
