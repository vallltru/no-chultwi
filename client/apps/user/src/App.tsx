import { useState } from 'react'
import { Stack } from './stackflow'
import { RecognitionContext, type PendingRecognition } from './types/faceRecognition'
import './App.css'

function App() {
  const [recognition, setRecognition] = useState<PendingRecognition | null>(null)

  return (
    <main className="app" onContextMenu={(event) => event.preventDefault()}>
      <RecognitionContext value={{ recognition, setRecognition }}>
        <Stack />
      </RecognitionContext>
    </main>
  )
}

export default App
