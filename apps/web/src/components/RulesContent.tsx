import { MY_3P_KL_V1 } from "@maju-ng/rulesets";

const r = MY_3P_KL_V1;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h3 className="text-base font-semibold">{title}</h3>
      <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-ink/85">{children}</div>
    </section>
  );
}

export function RulesContent() {
  return (
    <div>
      <p className="text-sm text-muted">
        {r.name}, ruleset {r.id} version {r.version}.
      </p>

      <Section title="Tiles and deal">
        <p>
          84 tiles: Dots 1 to 9 (four each), four winds (East, South, West, North), three dragons (Red, Green, White), four
          flowers, four seasons, four animals, four faces and four Fei.
        </p>
        <p>
          Each player gets 13 tiles; the dealer starts with 14 and opens by discarding. Bonus tiles (flowers, seasons, animals
          and faces) are exposed and replaced immediately from the back of the wall. The last {r.wall.reserveForDraws} tiles of
          the wall are never drawn normally.
        </p>
      </Section>

      <Section title="Turns and claims">
        <p>Play passes to the next seat. After a discard you may win, Pong, Kong or Chow, in that order of priority.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Chow may only be claimed from the player whose turn comes next.</li>
          <li>A Pong may use up to {r.claims.maxFeiInExposedPong} Fei; a Chow may use up to {r.claims.maxFeiInExposedChow} Fei.</li>
          <li>A Kong can be concealed, added to an existing Pong, or claimed from any discard. Fei cannot form a Kong.</li>
          <li>An added Kong opens a short window for another player to rob the Kong and win.</li>
        </ul>
      </Section>

      <Section title="Fei">
        <p>
          Fei are wild tiles. Discarding a Fei offers it instead: it counts as {r.fei.offeredFan} fan in your bonus pile and
          you draw a replacement. Fei used in an exposed set are raised automatically if you later offer a matching Fei. A
          winning hand with no flowers or seasons still wins as No Flower Win; offered Fei do not count against it.
        </p>
      </Section>

      <Section title="Winning and fan">
        <p>
          A winning hand needs at least {r.minimumFan} raw fan. Raw fan is capped when paid at {r.maximumPaidFan} paid fan. Each
          Bomb adds {r.scoring.bombFan} raw fan before that cap is applied.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>All Triplets {r.scoring.allTripletsFan}, All Sequences {r.scoring.allSequencesFan}, Seven Pairs {r.scoring.sevenPairsFan}</li>
          <li>Mixed One Suit {r.scoring.mixedOneSuitFan}, All Ones and Nines {r.scoring.allOnesAndNinesFan}, Small Three Fundamentals {r.scoring.smallThreeFundamentalsFan}</li>
          <li>Dragon set, seat wind set and round wind set {r.scoring.dragonSetFan} each; North set {r.scoring.northSetFan}</li>
          <li>Fully concealed discard win {r.scoring.fullyConcealedDiscardWinFan}, bonus replacement win {r.scoring.bonusReplacementWinFan}, Kong replacement win {r.scoring.kongReplacementWinFan}, robbing a Kong {r.scoring.robAddedKongFan}</li>
          <li>Bonus tiles: seat-matching flower or season {r.bonus.flowerSeatFan} each, flower or season sets {r.bonus.completeFlowersSetFan}, face, animal and offered Fei {r.bonus.faceFan} each</li>
        </ul>
        <p>
          Winning hands score the highest-paying valid reading of the tiles. Immediate bombs at the deal (Eight Flowers, Seven
          Robs One, Opening Four Fei) end the hand before play.
        </p>
      </Section>

      <Section title="Payments">
        <p>
          A win pays paid fan x {r.payments.winMultiplier} x {r.stake} point. On a self-draw both opponents pay the full amount; on
          a discard only the discarder pays. An immediate bomb pays {r.payments.immediateBombEachPaysMultiplier} points from each
          opponent.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Concealed Kong: {r.kong.concealedEachPays} points from each opponent</li>
          <li>Added Kong: {r.kong.addedEachPays} points from each opponent</li>
          <li>Claimed Kong: {r.kong.claimedDiscarderPays} points from the discarder</li>
        </ul>
        <p>
          A dangerous bomb discard doubles the discarder&apos;s liability when the winner has at least two open honour sets and the
          winning discard is an honour.
        </p>
      </Section>

      <Section title="Dealer and match">
        <p>
          The dealer stays on a dealer win or a draw; otherwise the dealership passes to the next seat. A match plays East,
          South and West rounds, then the highest score wins.
        </p>
      </Section>

      <Section title="Quick controls">
        <p>
          Tap a tile to lift it, then tap it again to discard. Win, Kong, Pong, Chow, Pass and Offer Fei buttons appear only
          when the move is legal. The turn timer plays for you when it runs out.
        </p>
      </Section>
    </div>
  );
}
