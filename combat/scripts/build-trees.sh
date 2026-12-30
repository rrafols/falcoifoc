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
