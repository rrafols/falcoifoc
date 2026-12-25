// Frames and sound into an MP4: H.264 (High), 60 frames a second, AAC stereo.
//   swift trailer/encode.swift frames sound.wav out.mp4 width height megabits [en]
// With `en`, frames e#####.jpg are used where they exist.
import AVFoundation
import CoreImage
import Foundation

let a = CommandLine.arguments, frames = a[1], width = Int(a[4])!, height = Int(a[5])!, rate = Int(a[6])! * 1_000_000, english = a.count > 7
let out = URL(fileURLWithPath: a[3]), files = FileManager.default
try? files.removeItem(at: out)
let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: rate, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 60, AVVideoExpectedSourceFrameRateKey: 60],
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height])
let sound = AVURLAsset(url: URL(fileURLWithPath: a[2]))
let track = try await sound.loadTracks(withMediaType: .audio)[0]
let reader = try AVAssetReader(asset: sound)
let samples = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
reader.add(samples)
reader.startReading()
let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 320_000])
video.expectsMediaDataInRealTime = false
audio.expectsMediaDataInRealTime = false
writer.add(video)
writer.add(audio)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

// Taken as they are: the frames are already in the colours of the screen.
let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
var frame = 0, soundEnds = false
while true {
  var did = false
  while !soundEnds && audio.isReadyForMoreMediaData {
    if let s = samples.copyNextSampleBuffer() { audio.append(s) } else { audio.markAsFinished(); soundEnds = true }
    did = true
  }
  if video.isReadyForMoreMediaData {
    let number = String(format: "%05d.jpg", frame), e = "\(frames)/e\(number)", f = "\(frames)/f\(number)"
    let path = english && files.fileExists(atPath: e) ? e : f
    guard files.fileExists(atPath: path) else { break }
    try autoreleasepool {
      guard let image = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.colorSpace: NSNull()]) else { throw CocoaError(.fileReadCorruptFile) }
      var buffer: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
      let k = CGFloat(width) / image.extent.width
      let small = k == 1 ? image : image.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: k, kCIInputAspectRatioKey: 1.0])
      context.render(small, to: buffer!, bounds: CGRect(x: 0, y: 0, width: width, height: height), colorSpace: nil)
      adaptor.append(buffer!, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: 60))
    }
    frame += 1
    did = true
  }
  if !did { usleep(2000) }
}
video.markAsFinished()
while !soundEnds { if audio.isReadyForMoreMediaData { if let s = samples.copyNextSampleBuffer() { audio.append(s) } else { audio.markAsFinished(); soundEnds = true } } else { usleep(2000) } }
await writer.finishWriting()
print(writer.status == .completed ? "\(out.lastPathComponent): \(frame) frames" : "FAILED: \(String(describing: writer.error))")
exit(writer.status == .completed ? 0 : 1)
