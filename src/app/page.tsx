import { CreateRoom, JoinByCode } from "./create-room";
import { FinishedGallery } from "./finished";

export default function Home() {
  return (
    <div className="home-wrap">
      <main className="home">
        <h1>
          Puzzle <span>Bareng</span>
        </h1>
        <p className="lead">
          Susun jigsaw puzzle bersama 1–10 teman secara langsung, di HP, tablet, atau laptop. Tanpa daftar akun.
        </p>
        <JoinByCode />
        <CreateRoom />
      </main>
      <FinishedGallery />
    </div>
  );
}
