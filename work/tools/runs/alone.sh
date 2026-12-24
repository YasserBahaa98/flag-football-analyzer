#!/bin/bash
# alone.sh command...: waits until all 3 places are free and holds them, for tests that measure time (lead only)
D=$(dirname "$0")/slots; exec 7>"$D/1" 8>"$D/2" 9>"$D/3"; flock 7; flock 8; flock 9; "$@"
