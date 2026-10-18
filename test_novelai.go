// +build ignore

package main

import (
	"fmt"
	"github.com/QuantumNous/new-api/relay/channel/novelai"
)

func main() {
	adaptor := &novelai.Adaptor{}
	fmt.Println("NovelAI adaptor created successfully")
	fmt.Println("Channel name:", adaptor.GetChannelName())
	fmt.Println("Model list:", adaptor.GetModelList())
}
