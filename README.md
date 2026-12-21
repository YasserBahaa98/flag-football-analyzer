# flag-football-analyzer

Turns flag football game video into analysis a coach can use. Early prototype.

## Try it

    python -m venv venv
    source venv/bin/activate        # Windows: venv\Scripts\activate
    pip install -r requirements.txt
    python track.py play.mp4 -o play_tracked.mp4

The first run downloads the detection model. The output has no sound.
It runs without a GPU, but slowly.

## What the first test showed

An 8 second play from handheld, ground level footage:

- Nearby players were detected well.
- Spectators, referees and other games were tracked too.
- IDs did not stay on one player: 23 IDs were used and only 1 lasted 80% of the clip.

## Next

1. Test on our own footage, from a fixed and elevated camera if possible.
2. Keep only people inside the field, and separate the two teams.
3. Map the field to yards for a top-down view.
4. 3D replay with Three.js.
5. Throwing and running technique with Sports2D on practice clips.

Game video is not committed to this repository.
