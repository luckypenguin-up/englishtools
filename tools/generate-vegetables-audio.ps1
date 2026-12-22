param([Parameter(Mandatory=$true)][string]$Document, [Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Speech
$zip = [System.IO.Compression.ZipFile]::OpenRead($Document)
try {
  $reader = [System.IO.StreamReader]::new($zip.GetEntry('word/document.xml').Open())
  try { [xml]$xml = $reader.ReadToEnd() } finally { $reader.Dispose() }
} finally { $zip.Dispose() }
$ns = [System.Xml.XmlNamespaceManager]::new($xml.NameTable)
$ns.AddNamespace('w','http://schemas.openxmlformats.org/wordprocessingml/2006/main')
$lines = @($xml.SelectNodes('//w:body/w:p',$ns) | ForEach-Object { ($_.SelectNodes('.//w:t',$ns) | ForEach-Object { $_.InnerText }) -join '' })
$start = [Array]::FindIndex($lines, [Predicate[string]]{ param($s) $s.Trim() -match '^Vegetables\s*[（(]新题[）)]$' })
if ($start -lt 0) { throw 'Vegetables heading not found' }
$end = $start + 1
while ($end -lt $lines.Count -and $lines[$end].Trim() -notmatch '^[A-Za-z].*[（(](新题|旧题)[）)]$') { $end++ }
$study = @(); $expressions = @(); $answers = @(); $questionCount = 0; $inQuestion = $false
for ($i = $start + 1; $i -lt $end; $i++) {
  $line = $lines[$i].Trim()
  if ($line -match '^[（(]\d+[）)]') { $inQuestion = $true; $questionCount++ }
  $english = [regex]::Matches($line, "[A-Za-z][A-Za-z ,.'’!?;:\-]*") | ForEach-Object { $_.Value.Trim() } | Where-Object { $_ }
  if (!$inQuestion) {
    $study += $english
    if ($line -match "^[•·●▪\-]\s*([A-Za-z][A-Za-z ’'-]+)\s*[\u4e00-\u9fff]") { $phrase = $Matches[1].Trim(); if ($phrase.Contains(' ')) { $expressions += $phrase } }
  } elseif ($questionCount -le 2) { $answers += $english }
}
$output = (Resolve-Path -LiteralPath $OutputDirectory).Path
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  $synth.Rate = -1
  $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(8000, [System.Speech.AudioFormat.AudioBitsPerSample]::Eight, [System.Speech.AudioFormat.AudioChannel]::Mono)
  foreach ($entry in @(@{name='study'; lines=$study}, @{name='expressions'; lines=$expressions}, @{name='answers'; lines=$answers})) {
    if (!$entry.lines.Count) { throw "Empty audio: $($entry.name)" }
    $target = [System.IO.Path]::GetFullPath((Join-Path $output "vegetables-$($entry.name).wav"))
    $synth.SetOutputToWaveFile($target, $format)
    $synth.Speak(($entry.lines -join '. '))
    $synth.SetOutputToNull()
  }
} finally { $synth.Dispose() }
