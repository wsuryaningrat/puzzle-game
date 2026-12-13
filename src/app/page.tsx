import { CreateRoom, JoinByCode } from "./create-room";
import { FinishedGallery } from "./finished";
import { SoundControl } from "@/client/sound-control";

export default function Home() {
  return (
    <div className="home-wrap">
      <main className="home">
        <header className="home-head">
          <div>
            <h1>
              🧩 Puzzle <span>Bareng</span>
            </h1>
            <p className="lead">Jigsaw online bareng 1–10 teman, di HP atau laptop. Tanpa akun.</p>
          </div>
          <SoundControl variant="pill" />
        </header>
        <JoinByCode />
        <CreateRoom />
      </main>
      <FinishedGallery />
    </div>
  );
}
