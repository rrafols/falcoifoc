#!/bin/sh
# build-trees.sh <tile.laz> <out dir> <tile>: the heights that build-trees.py needs. Needs PDAL and GDAL.
set -e
E=$(($(echo "$3" | cut -c1-3) * 1000)); N=$((4000000 + $(echo "$3" | cut -c4-6) * 1000))
B() { echo "([$E,$(awk "BEGIN{print $E+1000-$1/2}")],[$N,$(awk "BEGIN{print $N+1000-$1/2}")])"; }
one() { # name, classes, cell, what
  pdal translate "$1" "$2/$3_$4.tif" -f range --filters.range.limits="$5" --writers.gdal.resolution="$6" --writers.gdal.radius="$7" --writers.gdal.output_type="$8" --writers.gdal.bounds="$(B "$6")" --writers.gdal.nodata=-99 --writers.gdal.data_type=float
  gdal_translate -q -of ENVI "$2/$3_$4.tif" "$2/$3_$4.raw"
}
one "$1" "$2" "$3" veg 'Classification[4:5]' 0.5 0.4 max &
one "$1" "$2" "$3" top 'Classification[6:6]' 0.5 0.4 max &
one "$1" "$2" "$3" gnd 'Classification[2:2]' 2 2 mean &
wait
# Some tiles (431582, 433584) have no buildings (class 6): their roofs are among the trees. For those, whatever is 2.5 m above the ground and
# how many echoes of the laser it gives, from which roofs.py makes their heights.
if ! gdalinfo -stats "$2/$3_top.tif" 2>/dev/null | grep -q STATISTICS_MAXIMUM; then
  echo "$3: no buildings in it, by their echoes" >&2
  gdal_fillnodata.py -q -md 200 "$2/$3_gnd.tif" "$2/$3_full.tif"
  out() { echo "{\"type\":\"writers.gdal\",\"filename\":\"$2/$3_$4.tif\",\"dimension\":\"$5\",\"output_type\":\"$6\",\"resolution\":0.5,\"radius\":0.4,\"bounds\":\"$(B 0.5)\",\"nodata\":-99,\"data_type\":\"float\"}"; }
  echo "[\"$1\",{\"type\":\"filters.range\",\"limits\":\"Classification![7:7]\"},{\"type\":\"filters.hag_dem\",\"raster\":\"$2/$3_full.tif\"},{\"type\":\"filters.range\",\"limits\":\"HeightAboveGround[2.5:60]\"},$(out "$1" "$2" "$3" all Z max),$(out "$1" "$2" "$3" ret NumberOfReturns mean)]" | pdal pipeline --stdin
  for k in all ret; do gdal_translate -q -of ENVI "$2/$3_$k.tif" "$2/$3_$k.raw"; done
  python3 "$(dirname "$0")/roofs.py" "$2" "$3"
fi
