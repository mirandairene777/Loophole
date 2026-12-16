// For local tests only, copy to app/checkout-fixture/page.tsx before starting Next dev.
import Scan from "@/app/Scan";
export default function Fixture() {
  return (
    <Scan user="11111111-1111-1111-1111-111111111111" price="pri_fixture" />
  );
}
