// src/visionService.js — ВИПРАВЛЕНИЙ
export const analyzeFoodImage = async (imageBase64) => {
  try {
    const base64Data = imageBase64.split(',')[1] || imageBase64;
    const API_KEY = 'AIzaSyBrBjb89zm7Ykc04RZ_lct6L4TpB3fJozE';
    
    const response = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${API_KEY}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              image: {
                content: base64Data
              },
              features: [
                {
                  type: 'LABEL_DETECTION',
                  maxResults: 10
                }
              ]
            }
          ]
        })
      }
    );

    const data = await response.json();
    console.log('Відповідь від Vision API:', data);
    
    // ПЕРЕВІРКА: чи є responses і чи є labelAnnotations
    if (data.responses && 
        data.responses[0] && 
        data.responses[0].labelAnnotations && 
        data.responses[0].labelAnnotations.length > 0) {
      
      const labels = data.responses[0].labelAnnotations;
      
      // Шукаємо їжу серед результатів
      const foodLabels = labels.filter(label => 
        label.description.match(/food|pasta|chicken|salad|rice|meat|vegetable|fruit|bread|soup|pizza|burger|fish|egg|cheese|burrito|wrap|tortilla|recipe/i)
      );
      
      // Беремо перший результат (найточніший)
      const topLabel = foodLabels.length > 0 ? foodLabels[0] : labels[0];
      
      return {
        success: true,
        name: topLabel.description,
        confidence: topLabel.score,
        allLabels: labels.map(l => l.description)
      };
    }
    
    return {
      success: false,
      error: 'Не вдалося розпізнати зображення'
    };
    
  } catch (error) {
    console.error('Vision API error:', error);
    return {
      success: false,
      error: error.message
    };
  }
};