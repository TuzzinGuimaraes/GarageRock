import { describe, expect, it } from 'vitest';
import { detectarPlataforma, rotuloReferencia } from '../../web/src/lib/referencias.js';

describe('referências musicais: detectarPlataforma', () => {
  it('identifica YouTube em domínios principal, mobile, music e youtu.be', () => {
    expect(detectarPlataforma('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('YouTube');
    expect(detectarPlataforma('https://m.youtube.com/watch?v=abc123')).toBe('YouTube');
    expect(detectarPlataforma('https://music.youtube.com/watch?v=abc123')).toBe('YouTube');
    expect(detectarPlataforma('https://youtu.be/dQw4w9WgXcQ')).toBe('YouTube');
  });

  it('identifica Cifra Club, Spotify, Instagram, SoundCloud, TikTok e Bandcamp', () => {
    expect(detectarPlataforma('https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/')).toBe('Cifra Club');
    expect(detectarPlataforma('https://m.cifraclub.com/nirvana/smells-like-teen-spirit/')).toBe('Cifra Club');
    expect(detectarPlataforma('https://open.spotify.com/track/123')).toBe('Spotify');
    expect(detectarPlataforma('https://spotify.com/artist/456')).toBe('Spotify');
    expect(detectarPlataforma('https://www.instagram.com/reel/abc123/')).toBe('Instagram');
    expect(detectarPlataforma('https://instagr.am/p/abc123/')).toBe('Instagram');
    expect(detectarPlataforma('https://soundcloud.com/minha-banda/demo')).toBe('SoundCloud');
    expect(detectarPlataforma('https://on.soundcloud.com/xyz')).toBe('SoundCloud');
    expect(detectarPlataforma('https://www.tiktok.com/@minhabanda/video/123')).toBe('TikTok');
    expect(detectarPlataforma('https://vm.tiktok.com/ZM123/')).toBe('TikTok');
    expect(detectarPlataforma('https://osruidos.bandcamp.com/album/demo')).toBe('Bandcamp');
    expect(detectarPlataforma('https://bandcamp.com/tag/rock')).toBe('Bandcamp');
  });

  it('devolve Link para outros domínios, domínios parecidos e URLs inválidas', () => {
    expect(detectarPlataforma('https://minhabanda.com.br/som')).toBe('Link');
    expect(detectarPlataforma('https://notyoutube.com/watch?v=1')).toBe('Link');
    expect(detectarPlataforma('https://fake-spotify.com/track/1')).toBe('Link');
    expect(detectarPlataforma('nao-e-uma-url')).toBe('Link');
    expect(detectarPlataforma('')).toBe('Link');
  });
});

describe('referências musicais: rotuloReferencia', () => {
  it('usa o título informado quando não está vazio', () => {
    expect(rotuloReferencia('https://youtu.be/abc', '  Ensaio ao vivo  ')).toBe('Ensaio ao vivo');
  });

  it('gera rótulo legível sem www quando o título está vazio', () => {
    expect(rotuloReferencia('https://www.instagram.com/osruidosdf/', '')).toBe('instagram.com/osruidosdf');
    expect(rotuloReferencia('https://www.youtube.com/watch?v=abc123', '')).toBe('youtube.com');
    expect(rotuloReferencia('https://osruidos.bandcamp.com/', '')).toBe('osruidos.bandcamp.com');
  });

  it('não falha em URL inválida', () => {
    expect(rotuloReferencia('texto-solto', '')).toBe('texto-solto');
  });
});
